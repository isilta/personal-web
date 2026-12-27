/** @typedef {{ id: string, date?: Date, order?: number }} OrderedContent */

/**
 * @param {OrderedContent} a
 * @param {OrderedContent} b
 * @returns {number}
 */
export function compareContent(a, b) {
  const aTime = a.date?.getTime();
  const bTime = b.date?.getTime();
  if (aTime !== undefined && bTime !== undefined && aTime !== bTime) return bTime - aTime;
  if (aTime !== undefined && bTime === undefined) return -1;
  if (aTime === undefined && bTime !== undefined) return 1;
  return (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id);
}
