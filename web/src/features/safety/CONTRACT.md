# Safety and offline contract (Member 5)

## For Member 6: the app shell

- Keep one `<SafetyRoot>` around everything in the root layout. It brings the lock, the disguise, quick exit, wipe and offline support. `web/src/app/layout.tsx` shows it.
- `SafetyRoot` manages the manifest link, icons and tab title itself, because they change with the disguise. Please do not set `manifest` or `icons` in the layout's metadata.
- Installed apps open at `/safety`, because `/` does not exist yet. Once your home page is there, change `start_url` in the three files under `web/public/manifests/` to `/?as=...` and add `/` to `SHELL` in `web/public/sw.js`.
- `SHELL` in `web/public/sw.js` lists the pages that open offline. Add a page only if its HTML holds nothing personal. Raise `VERSION` when you change the list.
- `/emergency` and `/offline` open even when the app is locked. Any other page is covered by the lock screen.
- Show `/emergency`, or `<CallButtons />` from `@/features/safety/civic/Emergency`, whenever `urgency` is `emergency`.
- Service workers and the microphone need HTTPS, or `localhost`.

## For Member 3: the encryption helper

```ts
import { encryptBytes, decryptBytes, encryptJson, decryptJson,
         isUnlocked, hasPasscode, onLock, onPanic, LockedError, type Sealed } from "@/features/safety/crypto";

const sealed: Sealed = await encryptBytes(await photo.arrayBuffer(), recordId);
await db.put("evidence", { id: recordId, sealed });          // Sealed can be stored in IndexedDB as it is
const bytes = await decryptBytes(sealed, recordId);          // same recordId, or it fails

onLock(() => dropDecryptedPhotos());                          // the app locked: forget plain data
onPanic(() => db.close());                                    // everything is about to be erased
```

- AES-256-GCM with a new 12-byte IV each time. `Sealed` is `{ v: 1, iv: Uint8Array, data: ArrayBuffer }`.
- The second argument ties data to its record, so one record cannot be swapped for another. Use the record's id.
- Every call throws `LockedError` while locked or before a passcode is set. Check `hasPasscode()` first and send her to `/safety` to set one.
- The data key is random and stays in memory. It is stored only in wrapped form, under PBKDF2-SHA-256 with 600,000 rounds.
- Nobody can recover a forgotten passcode. Your vault screen should say so before she saves anything.
- `onPanic` must close your database, or the browser may refuse to delete it. The wipe finds databases by itself. For old browsers that cannot list them, name yours `shelaw-vault` or `shelaw-evidence`.
- Both listeners return a function that stops listening.

## Shared rules

- The wipe clears all of localStorage, sessionStorage, IndexedDB, Cache Storage, the origin's private files and the service worker.
- New localStorage keys should start with `app.` and never hold story text.
