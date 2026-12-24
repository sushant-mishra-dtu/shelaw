import { describe, expect, it } from "vitest";
import { dirForm } from "../content";
import {
  DIR_LIMITS,
  appendRepeatRow,
  buildDirDraftDocument,
  createBlankDraft,
  setDraftFieldValue,
  type DirDraftContent,
  type DirDraftDocument,
} from "../dir/model";
import type { EvidenceMetadata, EvidenceSummary } from "../vault/model";
import {
  buildDirChoices,
  collectDossierSources,
  countSelectedPhotos,
  dirChoiceKey,
  dirChoiceTexts,
  dossierFileName,
  evidenceDetailsOnly,
  formatDossierDate,
  selectedDirChoices,
  selectedEvidence,
} from "./model";

function uuid(value: number): string {
  return `00000000-0000-4000-8000-${value.toString(16).padStart(12, "0")}`;
}

function makeSeedDocument(): DirDraftDocument {
  let nextId = 1;
  let draft: DirDraftContent = createBlankDraft(dirForm, () => uuid(nextId++));
  const respondents = draft.sections.respondents;
  const incidents = draft.sections.incidents;
  if (respondents?.kind !== "repeat" || incidents?.kind !== "repeat") {
    throw new Error("expected repeat sections");
  }
  const firstRespondent = respondents.rows[0]!.id;
  const secondRespondent = uuid(40);
  const secondRespondentTwo = uuid(41);
  const firstIncident = incidents.rows[0]!.id;

  draft = setDraftFieldValue(draft, "complainant", "name", "Asha");
  draft = setDraftFieldValue(draft, "complainant", "age", "31");
  draft = setDraftFieldValue(draft, "complainant", "phone", "   ");
  draft = setDraftFieldValue(draft, "complainant", "present_address", "Safe shelter,\nDelhi");
  draft = setDraftFieldValue(draft, "respondents", "name", "First person", firstRespondent);
  draft = appendRepeatRow(draft, "respondents", secondRespondent);
  draft = setDraftFieldValue(draft, "respondents", "name", "", secondRespondent);
  draft = appendRepeatRow(draft, "respondents", secondRespondentTwo);
  draft = setDraftFieldValue(draft, "respondents", "name", "Later person", secondRespondentTwo);
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "relationship",
    "Brother",
    secondRespondentTwo,
  );
  draft = setDraftFieldValue(draft, "incidents", "physical", "Bodily hurt", firstIncident);
  draft = setDraftFieldValue(
    draft,
    "incidents",
    "sexual",
    ["other_degrading", "forced_intercourse"],
    firstIncident,
  );
  draft = setDraftFieldValue(
    draft,
    "orders",
    "wanted",
    ["compensation", "protection"],
  );
  return buildDirDraftDocument(draft, dirForm, DIR_LIMITS, 1500);
}

function metadata(kind: EvidenceMetadata["kind"], title: string): EvidenceMetadata {
  return {
    schema: 1,
    kind,
    title,
    addedAt: 1000,
    contentBytes: 12,
  };
}

describe("dossier source projection", () => {
  it("lists only saved non-blank answers in canonical order with stable keys", () => {
    const draft = makeSeedDocument();
    const choices = buildDirChoices(dirForm, draft);

    expect(choices.map((choice) => [choice.sectionId, choice.field.id, choice.value])).toEqual([
      ["complainant", "name", "Asha"],
      ["complainant", "age", "31"],
      ["complainant", "present_address", "Safe shelter,\nDelhi"],
      ["respondents", "name", "First person"],
      ["respondents", "name", "Later person"],
      ["respondents", "relationship", "Brother"],
      ["incidents", "physical", "Bodily hurt"],
      [
        "incidents",
        "sexual",
        ["forced_intercourse", "other_degrading"],
      ],
      ["orders", "wanted", ["protection", "compensation"]],
    ]);

    const firstRespondent = choices.find(
      (choice) => choice.sectionId === "respondents" && choice.value === "First person",
    );
    expect(firstRespondent?.rowId).toBe(uuid(1));
    expect(firstRespondent?.rowNumber).toBe(1);
    expect(firstRespondent?.key).toBe(
      dirChoiceKey("respondents", "name", uuid(1)),
    );

    const later = choices.find((choice) => choice.value === "Brother");
    expect(later?.rowNumber).toBe(2);
    expect(later?.sectionTitle.en).toBe("The person or people who hurt you");
    expect(later?.sectionSource).toBe("PWDVR-FORM-I");
    expect(dirForm.sources[later!.sectionSource]?.title).toContain("Form I");

    const orders = choices[choices.length - 1]!;
    expect(orders.optionSources).toEqual(["PWDVA-18", "PWDVA-22"]);
    expect(dirChoiceTexts(orders, "en")).toEqual({
      label: "Orders",
      values: ["Protection order (section 18)", "Compensation (section 22)"],
    });
  });

  it("returns no choices for a blank draft and exposes stable choice texts", () => {
    const blank = buildDirDraftDocument(
      createBlankDraft(dirForm, () => uuid(1)),
      dirForm,
      DIR_LIMITS,
      1500,
    );
    expect(buildDirChoices(dirForm, blank)).toEqual([]);

    const draft = makeSeedDocument();
    const choices = buildDirChoices(dirForm, draft);
    const name = choices.find((choice) => choice.sectionId === "complainant" && choice.field.id === "name")!;
    expect(dirChoiceTexts(name, "en")).toEqual({ label: "Name", values: ["Asha"] });
    expect(dirChoiceTexts(name, "hi")).toEqual({ label: "नाम", values: ["Asha"] });
  });

  it("collects relevant source references in selection order without duplicates", () => {
    const draft = makeSeedDocument();
    const choices = buildDirChoices(dirForm, draft);
    const orders = choices.find((choice) => choice.sectionId === "orders")!;
    const name = choices.find((choice) => choice.sectionId === "complainant" && choice.field.id === "name")!;

    expect(collectDossierSources(dirForm, [])).toEqual([]);
    expect(collectDossierSources(dirForm, [name]).map((entry) => entry.key)).toEqual([
      "PWDVR-FORM-I",
    ]);
    expect(collectDossierSources(dirForm, [orders, name]).map((entry) => entry.key)).toEqual([
      "PWDVR-FORM-I",
      "PWDVA-18",
      "PWDVA-22",
    ]);
    expect(collectDossierSources(dirForm, [orders])[0]?.source.checked).toBe("2026-12-22");
  });

  it("filters selected answers and evidence in canonical list order", () => {
    const draft = makeSeedDocument();
    const choices = buildDirChoices(dirForm, draft);
    const selectedKeys = new Set([choices[4]!.key, choices[0]!.key]);
    expect(selectedDirChoices(choices, selectedKeys).map((choice) => choice.value)).toEqual([
      "Asha",
      "Later person",
    ]);

    const evidence: EvidenceSummary[] = [
      { id: "a", metadata: metadata("text", "Note") },
      { id: "b", metadata: metadata("photo", "Photo") },
      { id: "c", metadata: metadata("document", "Paper") },
      { id: "d", metadata: metadata("audio", "Clip") },
    ];
    const selected = selectedEvidence(evidence, new Set(["d", "b"]));
    expect(selected.map((item) => item.id)).toEqual(["b", "d"]);
    expect(countSelectedPhotos(selected)).toBe(1);
    expect(countSelectedPhotos(evidence)).toBe(1);
    expect(selected.map(evidenceDetailsOnly)).toEqual([false, true]);
  });

  it("builds safe file names and localized dates", () => {
    const now = new Date(2026, 11, 24, 12, 0, 0).getTime();
    expect(dossierFileName(now)).toBe("shelaw-preparation-dossier-2026-12-24.pdf");
    expect(dossierFileName(Number.NaN)).toBe("shelaw-preparation-dossier.pdf");
    expect(formatDossierDate(now, "en")).toContain("2026");
    expect(formatDossierDate(now, "hi")).toContain("2026");
  });
});
