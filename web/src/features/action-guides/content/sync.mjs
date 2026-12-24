import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../../..");
const sourceDir = resolve(repoRoot, "content", "member3");
const targetDir = resolve(here, "generated");
const files = ["zero_fir_guide.json", "evidence_checklist.json", "dir_form.json"];

mkdirSync(targetDir, { recursive: true });
for (const file of files) {
  copyFileSync(resolve(sourceDir, file), resolve(targetDir, file));
}
