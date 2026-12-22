/**
 * Fingerprint or face unlock. It uses WebAuthn's PRF extension: the phone gives back a secret only after the check
 * passes, and that secret unwraps the data key. A plain yes or no from the phone would protect nothing.
 */
import { keyring } from "./index";
import type { UnlockResult } from "./keyring";

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export async function biometricSupported(): Promise<boolean> {
  try {
    if (typeof PublicKeyCredential === "undefined") return false;
    if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) return false;
    const caps = await PublicKeyCredential.getClientCapabilities?.();
    return (caps as Record<string, boolean> | undefined)?.["extension:prf"] === true;
  } catch {
    return false;
  }
}

async function secretFor(id: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<BufferSource | null> {
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: "public-key", id }],
      userVerification: "required",
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  return got?.getClientExtensionResults().prf?.results?.first ?? null;
}

export async function enrolBiometric(passcode: string): Promise<UnlockResult | { ok: false; reason: "unsupported" }> {
  const salt = random(32);
  try {
    const made = (await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        // Plain names, because phones list saved passkeys in their settings.
        rp: { name: "Notes" },
        user: { id: random(16), name: "notes", displayName: "Notes" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
        extensions: { prf: { eval: { first: salt } } },
      },
    })) as PublicKeyCredential | null;
    if (!made) return { ok: false, reason: "unsupported" };
    const id = new Uint8Array(made.rawId);
    const prf = made.getClientExtensionResults().prf;
    const secret = prf?.results?.first ?? (prf?.enabled ? await secretFor(id, salt) : null);
    if (!secret) return { ok: false, reason: "unsupported" };
    return await keyring.addBiometric(passcode, id, salt, secret);
  } catch {
    return { ok: false, reason: "unsupported" };
  }
}

export async function unlockWithBiometric(): Promise<boolean> {
  const saved = keyring.biometricCredential();
  if (!saved) return false;
  try {
    const secret = await secretFor(saved.id, saved.salt);
    return secret ? await keyring.unlockWithSecret(secret) : false;
  } catch {
    return false;
  }
}
