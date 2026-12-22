/** The one door into this slice for Member 3. See CONTRACT.md in the parent folder. */
import { Keyring } from "./keyring";

export { LockedError, type Sealed } from "./keyring";
export const keyring = new Keyring(() => localStorage);
export const { encryptBytes, decryptBytes, encryptJson, decryptJson, isUnlocked, hasPasscode, onLock } = keyring;
export { onPanic } from "../panic/listeners";
