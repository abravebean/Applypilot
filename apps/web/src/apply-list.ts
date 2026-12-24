/** Going through saved jobs one after another: which jobs, in what order, and which were applied to on the way. */
export interface ApplyList {
  ids: string[];
  applied: string[];
}

const ID = /^[0-9a-z]{6,20}$/;
export const newApplyList = (ids: readonly string[]): ApplyList => ({ ids: [...new Set(ids)].filter((id) => ID.test(id)), applied: [] });

/** What the tab had stored, or null when there is no list to go through. */
export function readApplyList(raw: unknown): ApplyList | null {
  const { ids, applied } = (raw ?? {}) as { ids?: unknown; applied?: unknown };
  if (!Array.isArray(ids)) return null;
  const list = newApplyList(ids.filter((x): x is string => typeof x === 'string'));
  return list.ids.length ? { ids: list.ids, applied: Array.isArray(applied) ? list.ids.filter((id) => applied.includes(id)) : [] } : null;
}

/** Where a job sits in the list (`at` counts from 1) and the one after it; null for a job that isn't in it. */
export function stepOf(list: ApplyList | null, id: string): { at: number; of: number; next: string | null } | null {
  const i = list ? list.ids.indexOf(id) : -1;
  return list && i >= 0 ? { at: i + 1, of: list.ids.length, next: list.ids[i + 1] ?? null } : null;
}

export const appliedIn = (list: ApplyList, id: string): ApplyList => (list.applied.includes(id) ? list : { ...list, applied: [...list.applied, id] });

/** The jobs after `id` still to apply to, in order. Empty for a job that isn't in the list. */
export function restOf(list: ApplyList | null, id: string): string[] {
  const i = list ? list.ids.indexOf(id) : -1;
  return list && i >= 0 ? list.ids.slice(i + 1).filter((x) => !list.applied.includes(x)) : [];
}
