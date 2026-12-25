/** True when every id in `subset` is present in `all`. */
export function idsAreSuperset(allIds: Iterable<string>, subsetIds: Iterable<string>): boolean {
  const have = allIds instanceof Set ? allIds : new Set(allIds);
  for (const id of subsetIds) {
    if (!have.has(id)) return false;
  }
  return true;
}

export function reportsAreSuperset<T extends { id: string }>(all: T[], subset: T[]): boolean {
  return idsAreSuperset(
    all.map((item) => item.id),
    subset.map((item) => item.id),
  );
}
