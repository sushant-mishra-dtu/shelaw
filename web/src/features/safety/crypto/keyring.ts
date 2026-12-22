/**
 * AES-256-GCM with a random data key. The passcode never encrypts data itself: it unlocks the data key,
 * so the passcode can change without touching what is already stored. The passcode is never saved.
 */

const ITERATIONS = 600_000;
const STORE_KEY = "app.lock";
export const MIN_PASSCODE = 6;

export interface Sealed {
  v: 1;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}
interface Wrapped {
  salt: string;
  iv: string;
  key: string;
}
interface LockRecord {
  v: 1;
  rounds: number;
  /** Lets the calculator disguise know the code can be typed on its keys. */
  digits: boolean;
  passcode: Wrapped;
  biometric?: Wrapped & { credential: string };
  misses: number;
  retryAt: number;
}
export type UnlockResult = { ok: true } | { ok: false; reason: "wrong" | "wait" | "not_set"; retryAt?: number };

export class LockedError extends Error {
  constructor() {
    super("The app is locked");
    this.name = "LockedError";
  }
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const AES = { name: "AES-GCM", length: 256 } as const;

async function keyFromPasscode(passcode: string, salt: Uint8Array<ArrayBuffer>, rounds: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passcode.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, material, AES, false, ["encrypt", "decrypt"]);
}
async function keyFromSecret(secret: BufferSource, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  const info = new TextEncoder().encode("app lock v1");
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info }, material, AES, false, ["encrypt", "decrypt"]);
}

/** After five misses each new try waits longer, up to five minutes. */
export const delayAfter = (misses: number) => (misses < 5 ? 0 : Math.min(300, 15 * 2 ** (misses - 5)) * 1000);

export class Keyring {
  private dataKey: CryptoKey | null = null;
  private readonly lockers = new Set<() => void>();
  private readonly watchers = new Set<() => void>();

  constructor(
    private readonly storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
    private readonly rounds = ITERATIONS,
    private readonly now: () => number = Date.now,
  ) {}

  private record(): LockRecord | null {
    try {
      const raw = this.storage().getItem(STORE_KEY);
      return raw ? (JSON.parse(raw) as LockRecord) : null;
    } catch {
      return null;
    }
  }
  private save(r: LockRecord) {
    this.storage().setItem(STORE_KEY, JSON.stringify(r));
  }
  private changed() {
    for (const w of this.watchers) w();
  }

  /** For the screens: called whenever locked or unlocked changes. */
  watch(listener: () => void): () => void {
    this.watchers.add(listener);
    return () => this.watchers.delete(listener);
  }

  hasPasscode = () => this.record() !== null;
  hasDigitsOnly = () => this.record()?.digits ?? false;
  hasBiometric = () => Boolean(this.record()?.biometric);
  biometricCredential = () => {
    const b = this.record()?.biometric;
    return b ? { id: unb64(b.credential), salt: unb64(b.salt) } : null;
  };
  isUnlocked = () => this.dataKey !== null;

  private async wrap(raw: BufferSource, key: CryptoKey, salt: Uint8Array): Promise<Wrapped> {
    const iv = random(12);
    return { salt: b64(salt), iv: b64(iv), key: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, raw)) };
  }
  private unwrap(w: Wrapped, key: CryptoKey): Promise<ArrayBuffer> {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(w.iv) }, key, unb64(w.key));
  }
  private async hold(raw: ArrayBuffer) {
    this.dataKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    new Uint8Array(raw).fill(0);
    this.changed();
  }

  /** First-time setup. Creates the data key and leaves the app unlocked. */
  async setPasscode(passcode: string): Promise<void> {
    if (this.record()) throw new Error("already_set");
    if (passcode.length < MIN_PASSCODE) throw new Error("too_short");
    const raw = random(32);
    const salt = random(16);
    const passcodeWrap = await this.wrap(raw, await keyFromPasscode(passcode, salt, this.rounds), salt);
    this.save({ v: 1, rounds: this.rounds, digits: /^\d+$/.test(passcode), passcode: passcodeWrap, misses: 0, retryAt: 0 });
    await this.hold(raw.buffer);
  }

  private async open(passcode: string): Promise<{ raw: ArrayBuffer; record: LockRecord } | Extract<UnlockResult, { ok: false }>> {
    const record = this.record();
    if (!record) return { ok: false, reason: "not_set" };
    if (this.now() < record.retryAt) return { ok: false, reason: "wait", retryAt: record.retryAt };
    try {
      const raw = await this.unwrap(record.passcode, await keyFromPasscode(passcode, unb64(record.passcode.salt), record.rounds));
      const fresh = { ...record, misses: 0, retryAt: 0 };
      this.save(fresh);
      return { raw, record: fresh };
    } catch {
      const misses = record.misses + 1;
      const wait = delayAfter(misses);
      const retryAt = wait ? this.now() + wait : 0;
      this.save({ ...record, misses, retryAt });
      return { ok: false, reason: "wrong", ...(retryAt ? { retryAt } : {}) };
    }
  }

  async unlock(passcode: string): Promise<UnlockResult> {
    const opened = await this.open(passcode);
    if ("ok" in opened) return opened;
    await this.hold(opened.raw);
    return { ok: true };
  }

  async changePasscode(current: string, next: string): Promise<UnlockResult> {
    if (next.length < MIN_PASSCODE) throw new Error("too_short");
    const opened = await this.open(current);
    if ("ok" in opened) return opened;
    const salt = random(16);
    const passcode = await this.wrap(opened.raw, await keyFromPasscode(next, salt, this.rounds), salt);
    this.save({ ...opened.record, rounds: this.rounds, digits: /^\d+$/.test(next), passcode });
    await this.hold(opened.raw);
    return { ok: true };
  }

  /** `secret` comes from the phone's fingerprint or face check, and only from there. */
  async addBiometric(passcode: string, credential: Uint8Array, salt: Uint8Array<ArrayBuffer>, secret: BufferSource): Promise<UnlockResult> {
    const opened = await this.open(passcode);
    if ("ok" in opened) return opened;
    const wrapped = await this.wrap(opened.raw, await keyFromSecret(secret, salt), salt);
    this.save({ ...opened.record, biometric: { ...wrapped, credential: b64(credential) } });
    await this.hold(opened.raw);
    return { ok: true };
  }
  async unlockWithSecret(secret: BufferSource): Promise<boolean> {
    const b = this.record()?.biometric;
    if (!b) return false;
    try {
      await this.hold(await this.unwrap(b, await keyFromSecret(secret, unb64(b.salt))));
      return true;
    } catch {
      return false;
    }
  }
  removeBiometric() {
    const r = this.record();
    if (!r) return;
    delete r.biometric;
    this.save(r);
    this.changed();
  }

  lock = () => {
    if (!this.dataKey) return;
    this.dataKey = null;
    for (const f of this.lockers) f();
    this.changed();
  };
  /** Runs when the app locks, so a screen can drop decrypted data. Returns a function that stops listening. */
  onLock = (listener: () => void): (() => void) => {
    this.lockers.add(listener);
    return () => this.lockers.delete(listener);
  };

  /**
   * `context` ties the data to where it belongs, for example a record's id. Opening it needs the same context,
   * so one record cannot be swapped for another unnoticed.
   */
  encryptBytes = async (bytes: BufferSource, context = ""): Promise<Sealed> => {
    if (!this.dataKey) throw new LockedError();
    const iv = random(12);
    const additionalData = new TextEncoder().encode(context);
    return { v: 1, iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, this.dataKey, bytes) };
  };
  decryptBytes = async (sealed: Sealed, context = ""): Promise<Uint8Array<ArrayBuffer>> => {
    if (!this.dataKey) throw new LockedError();
    const additionalData = new TextEncoder().encode(context);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv, additionalData }, this.dataKey, sealed.data));
  };
  encryptJson = (value: unknown, context = "") => this.encryptBytes(new TextEncoder().encode(JSON.stringify(value)), context);
  decryptJson = async <T>(sealed: Sealed, context = ""): Promise<T> =>
    JSON.parse(new TextDecoder().decode(await this.decryptBytes(sealed, context))) as T;
}
