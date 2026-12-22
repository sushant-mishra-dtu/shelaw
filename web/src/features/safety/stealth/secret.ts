import { keyring } from "../crypto";
import { MIN_PASSCODE } from "../crypto/keyring";
import { showHelpOnly, uncover } from "../settings";

/** Typed in the disguise, this opens help numbers without a passcode. It is the women's helpline number. */
export const HELP_CODE = "181";

/** True when the text was a way in. Otherwise the disguise just behaves like the app it looks like. */
export async function trySecret(typed: string): Promise<boolean> {
  const code = typed.trim();
  if (code === HELP_CODE) {
    showHelpOnly();
    return true;
  }
  if (code.length < MIN_PASSCODE || !keyring.hasPasscode()) return false;
  return (await keyring.unlock(code)).ok;
}

/** With no passcode set there is nothing to protect yet, so help screens may open the rest of the app. */
export const openWithoutPasscode = () => {
  if (!keyring.hasPasscode()) uncover();
};
