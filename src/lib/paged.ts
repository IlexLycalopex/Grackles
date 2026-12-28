/**
 * Reading everything, when everything is more than one answer.
 *
 * PostgREST caps a response at a thousand rows and says nothing about having
 * done so: the thousand-and-first book is simply not there. On a page that is a
 * missing book. In the duplicate check it is worse, because a book the check
 * cannot see is a book it calls new.
 *
 * Throws rather than returning what it had. A partial list that looks whole is
 * the exact failure this exists to prevent.
 */
const PAGE = 1000;

/** Every row of a query. The query must have a total order, or pages overlap. */
export async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  size = PAGE
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < size) return out;
  }
}

/**
 * A list of ids, in pieces short enough to travel.
 *
 * `.in()` puts its values in the address, and several hundred uuids make an
 * address a proxy will refuse.
 */
export function chunks<T>(items: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
