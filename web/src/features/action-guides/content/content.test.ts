import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { dirForm, evidenceChecklist, zeroFirGuide } from "./index";
import type {
  DirFieldType,
  LocalizedText,
  Source,
  SourcedText,
} from "./types";

function looksLikeRepoRoot(dir: string): boolean {
  return (
    existsSync(resolve(dir, "content", "member3", "zero_fir_guide.json")) &&
    existsSync(resolve(dir, "web", "package.json"))
  );
}

function findRepoRoot(start: string): string | null {
  let dir = resolve(start);
  while (true) {
    if (looksLikeRepoRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

const startDirs: string[] = [];
for (const candidate of [process.env.INIT_CWD, process.cwd()]) {
  if (candidate && !startDirs.includes(candidate)) startDirs.push(candidate);
}
const foundRoot = startDirs.map(findRepoRoot).find((v): v is string => v !== null);
if (!foundRoot) {
  throw new Error("Cannot locate the SheLaw repository root for content parity checks.");
}
const repoRoot: string = foundRoot;

function readJson(filePath: string): unknown {
  return JSON.parse(readFileSync(filePath, "utf8")) as unknown;
}

function canonical(name: string): string {
  return resolve(repoRoot, "content", "member3", name);
}

function generated(name: string): string {
  return resolve(
    repoRoot,
    "web",
    "src",
    "features",
    "action-guides",
    "content",
    "generated",
    name,
  );
}

function collectLocalized(
  value: unknown,
  path = "",
  found: { path: string; value: LocalizedText }[] = [],
): { path: string; value: LocalizedText }[] {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      collectLocalized(item, `${path}[${index}]`, found),
    );
    return found;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.en === "string" && typeof record.hi === "string") {
      found.push({
        path,
        value: { en: record.en, hi: record.hi },
      });
      return found;
    }
    for (const [key, child] of Object.entries(record)) {
      collectLocalized(child, path ? `${path}.${key}` : key, found);
    }
  }
  return found;
}

function expectSourceMetadata(sources: Record<string, Source>) {
  for (const [key, source] of Object.entries(sources)) {
    expect(source.title.trim(), `${key}.title`).not.toBe("");
    expect(source.checked, `${key}.checked`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    if (source.url !== null) {
      expect(source.url, `${key}.url`).toMatch(/^https:\/\//);
    }
  }
}

describe("action-guides canonical content", () => {
  it("keeps generated zero-fir JSON identical to canonical content", () => {
    const copied = readJson(generated("zero_fir_guide.json"));
    expect(copied).toEqual(readJson(canonical("zero_fir_guide.json")));
    expect(zeroFirGuide).toEqual(copied);
  });

  it("keeps generated checklist JSON identical to canonical content", () => {
    const copied = readJson(generated("evidence_checklist.json"));
    expect(copied).toEqual(readJson(canonical("evidence_checklist.json")));
    expect(evidenceChecklist).toEqual(copied);
  });

  it("keeps generated DIR form JSON identical to canonical content", () => {
    const copied = readJson(generated("dir_form.json"));
    expect(copied).toEqual(readJson(canonical("dir_form.json")));
    expect(dirForm).toEqual(copied);
  });

  it("has non-empty English and Hindi text for every localized value", () => {
    const entries = [
      ...collectLocalized(zeroFirGuide, "zeroFirGuide"),
      ...collectLocalized(evidenceChecklist, "evidenceChecklist"),
      ...collectLocalized(dirForm, "dirForm"),
    ];
    expect(entries.length).toBeGreaterThan(0);
    for (const { path, value } of entries) {
      expect(value.en.trim(), `${path}.en`).not.toBe("");
      expect(value.hi.trim(), `${path}.hi`).not.toBe("");
    }
  });

  it("declares only safe source metadata and keeps GUIDANCE unlinked", () => {
    expectSourceMetadata(zeroFirGuide.sources);
    expectSourceMetadata(evidenceChecklist.sources);
    expectSourceMetadata(dirForm.sources);
    expect(zeroFirGuide.sources.GUIDANCE?.url).toBeNull();
    expect(evidenceChecklist.sources.GUIDANCE?.url).toBeNull();
    expect(dirForm.sources.GUIDANCE).toBeUndefined();
  });

  it("has a declared source for every zero-fir statement and uses every source", () => {
    const statements: SourcedText[] = [
      zeroFirGuide.summary,
      zeroFirGuide.danger,
      ...zeroFirGuide.steps,
      ...zeroFirGuide.rights,
      ...zeroFirGuide.if_refused,
      ...zeroFirGuide.bring,
    ];
    const used = new Set<string>();
    for (const item of statements) {
      expect(
        zeroFirGuide.sources[item.source],
        `missing source ${item.source}`,
      ).toBeDefined();
      used.add(item.source);
    }
    expect(used).toEqual(new Set(Object.keys(zeroFirGuide.sources)));
  });

  it("has a declared source for every checklist statement and uses every source", () => {
    const statements: SourcedText[] = [
      evidenceChecklist.note,
      ...evidenceChecklist.groups.flatMap((group) => group.items),
      ...evidenceChecklist.packaging,
      ...evidenceChecklist.safety,
    ];
    const used = new Set<string>();
    for (const item of statements) {
      expect(
        evidenceChecklist.sources[item.source],
        `missing source ${item.source}`,
      ).toBeDefined();
      used.add(item.source);
    }
    expect(used).toEqual(new Set(Object.keys(evidenceChecklist.sources)));
  });

  it("keeps DIR source references declared and uses every DIR source", () => {
    const statements: SourcedText[] = [
      dirForm.intro,
      dirForm.signature,
      ...dirForm.who_fills_it,
      ...dirForm.officer_must,
    ];
    const used = new Set<string>([dirForm.form.source]);
    for (const item of statements) {
      expect(
        dirForm.sources[item.source],
        `missing source ${item.source}`,
      ).toBeDefined();
      used.add(item.source);
    }
    for (const section of dirForm.form.sections) {
      for (const field of section.fields) {
        for (const option of field.options ?? []) {
          if (!option.source) continue;
          expect(
            dirForm.sources[option.source],
            `missing source ${option.source}`,
          ).toBeDefined();
          used.add(option.source);
        }
      }
    }
    expect(used).toEqual(new Set(Object.keys(dirForm.sources)));
  });

  it("keeps DIR sections, fields and checklist options valid and unique", () => {
    const unique = (values: string[]) => new Set(values).size === values.length;
    const fieldTypes: readonly DirFieldType[] = [
      "text",
      "textarea",
      "number",
      "tel",
      "checklist",
    ];
    const repeatSections = dirForm.form.sections.filter((section) => section.repeat);

    expect(dirForm.version).toBe(1);
    expect(dirForm.feature).toBe(15);
    expect(unique(dirForm.form.sections.map((section) => section.id))).toBe(true);
    expect(
      unique(
        dirForm.form.sections.flatMap((section) =>
          section.fields.map((field) => `${section.id}:${field.id}`),
        ),
      ),
    ).toBe(true);
    expect(repeatSections.map((section) => section.id)).toEqual([
      "respondents",
      "children",
      "incidents",
    ]);

    for (const section of dirForm.form.sections) {
      for (const field of section.fields) {
        expect(fieldTypes).toContain(field.type);
        if (field.type === "checklist") {
          expect(field.options?.length ?? 0).toBeGreaterThan(0);
          expect(unique(field.options!.map((option) => option.id))).toBe(true);
        } else {
          expect(field.options).toBeUndefined();
        }
      }
    }
  });

  it("keeps content IDs unique within each list", () => {
    const unique = (values: string[]) => new Set(values).size === values.length;

    expect(unique(zeroFirGuide.steps.map((step) => step.id))).toBe(true);

    expect(unique(evidenceChecklist.groups.map((group) => group.id))).toBe(true);
    expect(
      unique(
        evidenceChecklist.groups.flatMap((group) =>
          group.items.map((item) => item.id),
        ),
      ),
    ).toBe(true);
    expect(
      unique(evidenceChecklist.packaging.map((item) => item.id)),
    ).toBe(true);

    for (const group of evidenceChecklist.groups) {
      expect(group.tags.length, `tags for ${group.id}`).toBeGreaterThan(0);
    }
  });
});
