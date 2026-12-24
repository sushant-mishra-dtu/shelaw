import { describe, expect, it } from "vitest";
import {
  DELHI_KYPS_ID,
  DELHI_STATE_UT_ID,
  NATIONAL_AND_DEDICATED_SOURCES,
  NCRB_LOCATOR_ID,
  OFFICIAL_SOURCES,
  SOURCE_CHECKED_DATE,
  STATE_UT_OPTIONS,
  getSourceById,
  getStateUt,
} from "./sources";

describe("police source registry", () => {
  it("covers 28 States and 8 Union Territories with unique IDs and a portal source each", () => {
    expect(STATE_UT_OPTIONS).toHaveLength(36);
    expect(new Set(STATE_UT_OPTIONS.map((option) => option.id)).size).toBe(36);
    expect(
      new Set(STATE_UT_OPTIONS.map((option) => option.sourceId)).size,
    ).toBe(36);
    expect(
      STATE_UT_OPTIONS.filter((option) => option.kind === "state"),
    ).toHaveLength(28);
    expect(
      STATE_UT_OPTIONS.filter((option) => option.kind === "union_territory"),
    ).toHaveLength(8);

    for (const option of STATE_UT_OPTIONS) {
      const source = getSourceById(option.sourceId);
      expect(source, option.name).toBeDefined();
      expect(source!.category).toBe("state_portal");
      expect(source!.stateUtId).toBe(option.id);
      expect(source!.name.toLowerCase()).toContain(option.name.toLowerCase());
      expect(getStateUt(option.id)).toEqual(option);
    }
  });

  it("keeps official names, HTTPS URLs, coverage notes and checked dates together", () => {
    expect(new Set(OFFICIAL_SOURCES.map((source) => source.id)).size).toBe(
      OFFICIAL_SOURCES.length,
    );

    for (const source of OFFICIAL_SOURCES) {
      expect(source.name.trim().length).toBeGreaterThan(0);
      expect(source.coverageNote.en.trim().length).toBeGreaterThan(0);
      expect(source.coverageNote.hi.trim().length).toBeGreaterThan(0);
      expect(source.checked).toBe(SOURCE_CHECKED_DATE);
      expect(source.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const url = new URL(source.url);
      expect(url.protocol, source.id).toBe("https:");
      expect(url.username, source.id).toBe("");
      expect(url.password, source.id).toBe("");
      expect(
        url.hostname.endsWith(".gov.in") || url.hostname.endsWith(".nic.in"),
        source.id,
      ).toBe(true);
      expect(source.url).not.toMatch(/\s/);
    }
  });

  it("does not bundle station records or inferred jurisdiction fields", () => {
    const allowedKeys = new Set([
      "id",
      "name",
      "url",
      "checked",
      "coverageNote",
      "category",
      "stateUtId",
    ]);

    for (const source of OFFICIAL_SOURCES) {
      for (const key of Object.keys(source)) {
        expect(allowedKeys.has(key), `${source.id}.${key}`).toBe(true);
      }
    }
  });

  it("provides the NCRB national locator and a dedicated Delhi Police KYPS entry", () => {
    const ncrb = getSourceById(NCRB_LOCATOR_ID);
    expect(ncrb?.category).toBe("national_locator");
    expect(ncrb?.stateUtId).toBeUndefined();
    expect(ncrb?.url).toBe(
      "https://digitalpolicecitizenservices.gov.in/centercitizen/login.htm",
    );

    const kyps = getSourceById(DELHI_KYPS_ID);
    expect(kyps?.category).toBe("dedicated_locator");
    expect(kyps?.stateUtId).toBe(DELHI_STATE_UT_ID);
    expect(kyps?.url).toBe("https://delhipolice.gov.in/kyps");
    expect(getStateUt(DELHI_STATE_UT_ID)?.name).toBe("Delhi");

    expect(NATIONAL_AND_DEDICATED_SOURCES.map((source) => source.id)).toEqual([
      NCRB_LOCATOR_ID,
      DELHI_KYPS_ID,
    ]);
  });

  it("keeps State names alphabetical, followed by Union Territories alphabetically", () => {
    const states = STATE_UT_OPTIONS.filter((option) => option.kind === "state");
    const unionTerritories = STATE_UT_OPTIONS.filter(
      (option) => option.kind === "union_territory",
    );
    const stateNames = states.map((option) => option.name);
    const unionTerritoryNames = unionTerritories.map((option) => option.name);

    expect(stateNames).toEqual([...stateNames].sort((a, b) => a.localeCompare(b)));
    expect(unionTerritoryNames).toEqual(
      [...unionTerritoryNames].sort((a, b) => a.localeCompare(b)),
    );
    expect(STATE_UT_OPTIONS.slice(0, states.length)).toEqual(states);
  });
});
