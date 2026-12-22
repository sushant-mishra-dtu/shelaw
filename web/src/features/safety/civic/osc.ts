import data from "../data/osc.json";

export type Centre = (typeof data.centres)[number];
export const CENTRES: readonly Centre[] = data.centres;
export const OSC_INFO = { source_url: data.source_url, list_year: data.list_year, checked: data.checked, services: data.services };

/** Finds centres by district, area, address or PIN code. */
export function searchCentres(query: string): Centre[] {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.length === 0) return [...CENTRES];
  return CENTRES.filter((c) => {
    const all = `${c.district.en} ${c.district.hi} ${c.address} ${c.areas}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

export function distanceKm([lat1, lon1]: readonly number[], [lat2, lon2]: readonly number[]): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat2! - lat1!) * r) / 2) ** 2 + Math.cos(lat1! * r) * Math.cos(lat2! * r) * Math.sin(((lon2! - lon1!) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Nearest first. Empty when she is far from every centre on the list, so the app can point to 181 instead. */
export function nearestCentres(here: readonly [number, number], withinKm = 40): Centre[] {
  const sorted = CENTRES.map((c) => ({ c, km: distanceKm(here, c.approx) })).sort((a, b) => a.km - b.km);
  return sorted[0]!.km > withinKm ? [] : sorted.map((x) => x.c);
}
