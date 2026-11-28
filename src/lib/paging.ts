// ---------------------------------------------------------------------------
// EVERY ROW A QUERY MATCHES, IN 1,000-ROW REQUESTS.
//
// POSTGREST CAPS A RESPONSE AT 1,000 ROWS HOWEVER LARGE THE `limit` SAYS, and
// it does it SILENTLY — no error, no flag, just a thousand rows. So
// `.limit(20000)` is not a bigger request, it is a lie that reads like a
// precaution, which is why this kept being written and kept not being noticed.
//
// Reported from use, 2026-09-14: Product & Party Search on ORION-G — 2,547
// machines on the register, and the serial box said "0 of 1000" and could not
// find serial 2410. The count beside the product was right (a VIEW computes it
// server-side); the list of serials was the first thousand of two and a half.
//
// It had been diagnosed ONCE, for `listCallRequests`, and the note there says
// exactly this. The fix went into that one function and the same `.limit(n)`
// was left in a dozen others — so this is the shared one, and `check:ui`
// refuses a new unpaged `.limit()` above the cap.
//
// ORDER IS NOT OPTIONAL WHEN PAGING. Without one, PostgREST may return page 2
// overlapping page 1 and a row is then dropped or doubled, which is worse than
// truncation because it looks complete. Every caller passes a deterministic
// order — the primary key where there is one.
export const PG_PAGE = 1000;
export async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string; code?: string } | null }>,
  cap = 100000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += PG_PAGE) {
    const { data, error } = await page(from, Math.min(from + PG_PAGE, cap) - 1);
    if (error) throw new Error(pageError(error));
    const rows = data ?? [];
    out.push(...rows);
    // A short page is the last page. Asking again would cost a request to be
    // told the same thing.
    if (rows.length < PG_PAGE) break;
  }
  return out;
}

// ===========================================================================
// EVERY DISTINCT VALUE OF ONE COLUMN, AND NEVER A PREFIX OF THEM.
//
// Reported 2026-09-28/29: Product & Party Search offered 26 products and a
// Call Registration Request offered 6, where the register holds 44 -- VEGA
// among them, with 268 machines. The hand-written loop this replaces read the
// register a thousand rows at a time SORTED BY THE COLUMN and did
// `if (error) break`, then returned what it had collected. So a single failed
// request -- a timeout, a dropped mobile connection -- ended the walk part-way
// and the names reached so far came back AS THE WHOLE LIST: the first 26
// alphabetically, ending at MONNAL T75, which is exactly what was on screen.
// Nothing said it had stopped. The picker then told people "Nothing matches"
// for products that exist, which reads as missing data, and was chased as
// missing data twice before the loop was read.
//
// So: a failing page is RETRIED, because the likeliest cause is transient; and
// one that still fails THROWS, naming how far the walk got. A caller that
// catches it can say "could not load the list" -- the true statement -- instead
// of offering a short list that looks complete. That is the same contract
// `allRows` above has always had; this was a second copy of it that did not.
//
// Ordered by the column itself, so the same value sits at the same position
// whatever order its ties come in and no value can fall between two pages.
// ===========================================================================
export async function distinctValues(
  page: (from: number, to: number) => PromiseLike<{ data: Record<string, unknown>[] | null; error: { message?: string; code?: string } | null }>,
  column: string,
  opts: { max?: number; retries?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<string[]> {
  const max = opts.max ?? 40000;
  const retries = opts.retries ?? 2;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const set = new Set<string>();
  for (let from = 0; from < max; from += PG_PAGE) {
    const to = Math.min(from + PG_PAGE, max) - 1;
    let res = await page(from, to);
    for (let attempt = 1; res.error && attempt <= retries; attempt++) {
      await wait(400 * attempt);
      res = await page(from, to);
    }
    if (res.error) {
      throw new Error(`${pageError(res.error)} (the list stopped after ${set.size} value${set.size === 1 ? '' : 's'}, `
        + `at row ${from.toLocaleString()} -- it is incomplete, so it was not shown).`);
    }
    const rows = res.data ?? [];
    rows.forEach((r) => { const v = String(r[column] ?? '').trim(); if (v) set.add(v); });
    if (rows.length < PG_PAGE) break;
  }
  return [...set].sort();
}

// The message a failing page reports. Deliberately NOT `errMsg` from
// ./supabase: importing that file pulls in `import.meta.env` and the Supabase
// client, and this module exists to be importable without either. The two
// phrasings people act on are kept.
function pageError(e: { message?: string; code?: string }): string {
  const m = String(e?.message ?? 'Unknown error');
  if (m.startsWith('RBAC: ')) return m.slice(6).replace(/^./, (c) => c.toUpperCase()) + '.';
  if (e?.code === '42501' || /row-level security/i.test(m)) return 'Your role does not have permission for this action.';
  return m;
}

// ===========================================================================
// RE-READ AS FAR AS THE READER HAD GOT (finding 22).
//
// A register that loads a page at a time and refreshes itself every half hour
// used to refresh by reading PAGE ONE AGAIN -- so somebody who had pressed
// Load more twice was put back to the first thousand rows, with no word said.
// This re-reads the first `want` rows, a page at a time (the server caps every
// response at PG_PAGE, so one big request is not an option), and says whether
// more may exist beyond them: true only when the last page came back FULL,
// which is the same end-of-data signal the pagers use.
//
// `page(limit, offset)` is the screen's own list function, so the order is the
// one it already pages in -- which must be unique, or re-reading several pages
// can hand one row to two pages and another to none.
// ===========================================================================
export async function readUpTo<T>(
  page: (limit: number, offset: number) => Promise<T[]>,
  want: number,
  size = PG_PAGE,
): Promise<{ rows: T[]; more: boolean }> {
  // IN PARALLEL. `load()` is also what runs after every approval, so reading
  // five loaded pages one after another made each action wait five round
  // trips. How many pages are wanted is known up front, so they are asked for
  // together and then walked IN ORDER, stopping at the first short page --
  // exactly the answer the sequential loop gave. The only cost is a request
  // or two for pages past the end when the register has shrunk.
  const upTo = Math.max(size, want);
  const offsets: number[] = [];
  for (let from = 0; from < upTo; from += size) offsets.push(from);
  const pages = await Promise.all(offsets.map((from) => page(size, from)));
  const rows: T[] = [];
  let more = false;
  for (const got of pages) {
    rows.push(...got);
    more = got.length === size;
    if (!more) break;
  }
  return { rows, more };
}

// ---------------------------------------------------------------------------
// EVERY REGISTER OPENS WITH, AND LOADS MORE BY, 2,000 ROWS (the user,
// 2026-11-28: "Load all Registers with 2000 Rows to start with - The Max it can
// load in 1 Go and every Load more should be set to the Max it can load in 1
// go"). PostgREST answers at most PG_PAGE (1,000) rows per request, silently,
// so a screen's page of 2,000 is read in slices by readSliced -- asking for
// 2,000 in one request would return 1,000 and read as the end of the register.
// ---------------------------------------------------------------------------
export const REGISTER_PAGE = 2000;

/** `want` rows from `offset`, read `size` at a time in order, stopping at the
 *  first short slice (the end). Never more than `want`. */
export async function readSliced<T>(
  page: (limit: number, offset: number) => Promise<T[]>,
  offset: number,
  want: number,
  size = PG_PAGE,
): Promise<T[]> {
  const out: T[] = [];
  while (out.length < want) {
    const n = Math.min(size, want - out.length);
    const got = await page(n, offset + out.length);
    out.push(...got);
    if (got.length < n) break;
  }
  return out;
}

/** HOW MANY ROWS A LOAD MORE FETCHES: as many as are already loaded, at least
 *  REGISTER_PAGE -- so each Load more DOUBLES what is on screen (2,000 -> 4,000
 *  -> 8,000 ...). The user, 2026-11-28: "Load more used to double each time for
 *  all registers" -- asked, chose "Double each time, everywhere". */
export const nextLoad = (loaded: number): number => Math.max(REGISTER_PAGE, loaded);
