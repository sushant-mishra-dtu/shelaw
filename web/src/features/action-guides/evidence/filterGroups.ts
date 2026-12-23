import type { ChecklistGroup } from "../content/types";

/**
 * No tags (or an empty tag list) means show everything.
 * Otherwise a group is shown when at least one of its tags is selected.
 */
export function filterGroups<T extends Pick<ChecklistGroup, "tags">>(
  groups: readonly T[],
  activeTags?: readonly string[],
): T[] {
  if (!activeTags || activeTags.length === 0) return [...groups];
  const selected = new Set(activeTags);
  return groups.filter((group) => group.tags.some((tag) => selected.has(tag)));
}
