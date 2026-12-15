import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

/**
 * Data access for the Listening Party.
 *
 * Replaces the synchronous loaders in the old repo's src/lib/data.ts. Those
 * read YAML at build time and could be plain module constants; these are
 * per-request queries scoped to a workspace, so everything is async and takes
 * an explicit `workspaceId`. There is no ambient "current season" — the caller
 * says what it wants.
 */

export interface Contributor {
  id: string;
  slug: string;
  name: string;
  color: string;
  userId: string | null;
}

export interface Selection {
  id: string;
  week: number;
  yearSlot: number;
  album: string;
  artist: string;
  status: 'completed' | 'upcoming';
  artworkUrl: string;
  links: { wikipedia: string; spotify: string; youtube: string };
  notes: string;
  contributor: Contributor;
  /** Season slug, e.g. '2026'. The artists page spans seasons and needs it. */
  seasonSlug: string;
  /** Season primary key, so the edit form can offer to move a pick. */
  seasonId: string;
}

export interface Season {
  id: string;
  slug: string;
  title: string;
  description: string;
  totalWeeks: number;
  status: string;
  sortOrder: number;
}

export interface SeasonWithPicks extends Season {
  selections: Selection[];
}

const CONTRIBUTOR_COLUMNS = 'id, slug, name, color, user_id';

const SELECTION_COLUMNS = `
  id, week, year_slot, album, artist, status, artwork_url,
  link_wikipedia, link_spotify, link_youtube, notes,
  lp_contributors ( ${CONTRIBUTOR_COLUMNS} ),
  lp_seasons ( id, slug )
`;

type RawContributor = {
  id: string;
  slug: string;
  name: string;
  color: string;
  user_id: string | null;
};

function toContributor(row: RawContributor): Contributor {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    color: row.color,
    userId: row.user_id,
  };
}

/** Stands in for a contributor row that RLS returned but the join lost. */
const UNKNOWN_CONTRIBUTOR: Contributor = {
  id: '',
  slug: 'unknown',
  name: 'Unknown',
  color: '#888888',
  userId: null,
};

function toSelection(row: any): Selection {
  return {
    id: row.id,
    week: row.week,
    yearSlot: row.year_slot,
    album: row.album,
    artist: row.artist,
    status: row.status === 'completed' ? 'completed' : 'upcoming',
    artworkUrl: row.artwork_url ?? '',
    links: {
      wikipedia: row.link_wikipedia ?? '',
      spotify: row.link_spotify ?? '',
      youtube: row.link_youtube ?? '',
    },
    notes: row.notes ?? '',
    contributor: row.lp_contributors ? toContributor(row.lp_contributors) : UNKNOWN_CONTRIBUTOR,
    seasonSlug: row.lp_seasons?.slug ?? '',
    seasonId: row.lp_seasons?.id ?? '',
  };
}

export async function loadContributors(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<Contributor[]> {
  const { data } = await supabase
    .from('lp_contributors')
    .select(CONTRIBUTOR_COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('sort_order');

  return (data ?? []).map(toContributor);
}

export async function loadSeasons(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<Season[]> {
  const { data } = await supabase
    .from('lp_seasons')
    .select('id, slug, title, description, total_weeks, status, sort_order')
    .eq('workspace_id', workspaceId)
    .order('sort_order');

  return (data ?? []).map(s => ({
    id: s.id,
    slug: s.slug,
    title: s.title,
    description: s.description,
    totalWeeks: s.total_weeks,
    status: s.status,
    sortOrder: s.sort_order,
  }));
}

/**
 * The season a workspace opens on: the last one marked active, falling back to
 * the last season of any kind. Mirrors how the old index.astro picked the last
 * `status: active` entry in seasons.yaml.
 */
export function pickCurrentSeason(seasons: Season[]): Season | null {
  if (seasons.length === 0) return null;
  const active = seasons.filter(s => s.status === 'active');
  return active.length > 0 ? active[active.length - 1]! : seasons[seasons.length - 1]!;
}

export async function loadSeason(
  supabase: SupabaseClient<Database>,
  workspaceId: string,
  seasonSlug: string
): Promise<SeasonWithPicks | null> {
  const { data: season } = await supabase
    .from('lp_seasons')
    .select('id, slug, title, description, total_weeks, status, sort_order')
    .eq('workspace_id', workspaceId)
    .eq('slug', seasonSlug)
    .maybeSingle();

  if (!season) return null;

  const { data: picks } = await supabase
    .from('lp_selections')
    .select(SELECTION_COLUMNS)
    .eq('season_id', season.id)
    .order('week');

  return {
    id: season.id,
    slug: season.slug,
    title: season.title,
    description: season.description,
    totalWeeks: season.total_weeks,
    status: season.status,
    sortOrder: season.sort_order,
    selections: (picks ?? []).map(toSelection),
  };
}

export async function loadAllSelections(
  supabase: SupabaseClient<Database>,
  workspaceId: string
): Promise<Selection[]> {
  const { data } = await supabase
    .from('lp_selections')
    .select(SELECTION_COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('week');

  return (data ?? []).map(toSelection);
}

export async function loadSelection(
  supabase: SupabaseClient<Database>,
  selectionId: string
): Promise<Selection | null> {
  const { data } = await supabase
    .from('lp_selections')
    .select(SELECTION_COLUMNS)
    .eq('id', selectionId)
    .maybeSingle();

  return data ? toSelection(data) : null;
}

// ── Derived views ───────────────────────────────────────────────────
// Ported from the old src/lib/data.ts so the pages render identically.

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** The completed pick with the highest week number. */
export function nowPlaying(selections: Selection[]): Selection | null {
  const completed = selections.filter(s => s.status === 'completed');
  if (completed.length === 0) return null;
  return completed.reduce((best, s) => (s.week > best.week ? s : best));
}

/**
 * Every completed pick in the latest completed week. Usually one, but a week
 * can be shared: the end-of-season second chances put two people on the same
 * week, and both are playing.
 */
export function nowPlayingWeek(selections: Selection[]): Selection[] {
  const current = nowPlaying(selections);
  if (!current) return [];
  return selections.filter(s => s.status === 'completed' && s.week === current.week);
}

/**
 * Weeks rather than picks. The progress bar is "Week n of total", and a week
 * two people share is still one week.
 */
export function countWeeks(selections: Selection[]): { completed: number; upcoming: number } {
  const done = new Set(selections.filter(s => s.status === 'completed').map(s => s.week));
  const todo = new Set(
    selections.filter(s => s.status === 'upcoming' && !done.has(s.week)).map(s => s.week)
  );
  return { completed: done.size, upcoming: todo.size };
}

/**
 * Picks for a year the season had already moved on from: the second chance at
 * an album that missed out first time.
 *
 * "Moved on" matters. 2027 gives each year three weeks in a row, one for each
 * picker, and none of those is a second chance. A pick is one only when the
 * year came round before and another year was played in between, as when the
 * last week of 2026 goes back to 1990.
 */
export function secondChances(selections: Selection[]): Set<string> {
  const ids = new Set<string>();
  for (const s of selections) {
    const earlier = selections.filter(o => o.yearSlot === s.yearSlot && o.week < s.week);
    if (earlier.length === 0) continue;
    const last = Math.max(...earlier.map(o => o.week));
    const movedOn = selections.some(
      // Up to and including its own week: a shared last week that goes back to
      // the year just played has still moved on, through its other pick.
      o => o.week > last && o.week <= s.week && o.yearSlot !== s.yearSlot
    );
    if (movedOn) ids.add(s.id);
  }
  return ids;
}

/**
 * An upcoming week with its album already chosen: picked ahead and kept
 * hidden until it is revealed by marking it completed. Nothing that renders an
 * upcoming pick should print its album, artist or notes.
 */
export function isSealed(s: Selection): boolean {
  return s.status === 'upcoming' && Boolean(s.album.trim() || s.artist.trim());
}

/**
 * Who is picking this week and next: the picks still to come in the earliest
 * week that has any, and in the week after that. A shared week gives more
 * than one name.
 */
export function pickingOrder(selections: Selection[]): { thisWeek: Selection[]; nextWeek: Selection[] } {
  const upcoming = selections.filter(s => s.status === 'upcoming');
  const weeks = [...new Set(upcoming.map(s => s.week))].sort((a, b) => a - b);
  const at = (w: number | undefined) => (w === undefined ? [] : upcoming.filter(s => s.week === w));
  return { thisWeek: at(weeks[0]), nextWeek: at(weeks[1]) };
}

/** Completed picks grouped by the year they represent, oldest year first. */
export function groupByYear(selections: Selection[]): [number, Selection[]][] {
  const byYear = new Map<number, Selection[]>();
  for (const sel of selections) {
    if (!byYear.has(sel.yearSlot)) byYear.set(sel.yearSlot, []);
    byYear.get(sel.yearSlot)!.push(sel);
  }
  return [...byYear.entries()].sort(([a], [b]) => a - b);
}

export interface ArtistSummary {
  name: string;
  slug: string;
  picks: Selection[];
}

/** Every artist with at least one completed pick, alphabetical. */
export function groupByArtist(selections: Selection[]): ArtistSummary[] {
  const byArtist = new Map<string, Selection[]>();
  for (const sel of selections) {
    if (sel.status !== 'completed' || !sel.artist) continue;
    if (!byArtist.has(sel.artist)) byArtist.set(sel.artist, []);
    byArtist.get(sel.artist)!.push(sel);
  }
  return [...byArtist.entries()]
    .map(([name, picks]) => ({ name, slug: slugify(name), picks }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
