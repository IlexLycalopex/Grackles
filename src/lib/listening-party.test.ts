import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countWeeks,
  isSealed,
  groupByYear,
  nowPlaying,
  nowPlayingWeek,
  pickingOrder,
  secondChances,
  type Selection,
} from './listening-party.ts';

/**
 * A season ends on a shared week: two people each bring the album that should
 * have won a year it lost. The page has to count that as one week, show both
 * as playing, and know which picks are the second chances.
 */

let n = 0;
function pick(
  week: number,
  yearSlot: number,
  who: string,
  status: 'completed' | 'upcoming' = 'completed'
): Selection {
  n += 1;
  return {
    id: `p${n}`,
    week,
    yearSlot,
    album: `Album ${n}`,
    artist: `Artist ${n}`,
    status,
    artworkUrl: '',
    links: { wikipedia: '', spotify: '', youtube: '' },
    notes: '',
    contributor: { id: who, slug: who, name: who, color: '#000', userId: null },
    seasonSlug: '2026',
    seasonId: 's',
  };
}

const ordinary = [pick(1, 1990, 'jamie'), pick(2, 1991, 'nick'), pick(3, 1992, 'chris')];

test('a season of one pick a week counts its picks as weeks', () => {
  assert.deepEqual(countWeeks(ordinary), { completed: 3, upcoming: 0 });
  assert.equal(secondChances(ordinary).size, 0);
  assert.deepEqual(nowPlayingWeek(ordinary).map(s => s.week), [3]);
});

test('a shared final week is one week, and both picks are playing', () => {
  const a = pick(4, 1990, 'jamie');
  const b = pick(4, 1992, 'nick');
  const season = [...ordinary, a, b];

  assert.deepEqual(countWeeks(season), { completed: 4, upcoming: 0 });
  assert.deepEqual(nowPlayingWeek(season).map(s => s.id).sort(), [a.id, b.id].sort());
  assert.equal(nowPlaying(season)?.week, 4);
});

test('the later pick for a year already taken is the second chance, not the original', () => {
  const a = pick(4, 1990, 'jamie');
  const b = pick(4, 1992, 'nick');
  const chances = secondChances([...ordinary, a, b]);

  assert.deepEqual([...chances].sort(), [a.id, b.id].sort());
  assert.ok(!chances.has(ordinary[0]!.id));
});

test('a second chance for a year the season never reached is not one', () => {
  const late = pick(4, 1975, 'jamie');
  assert.equal(secondChances([...ordinary, late]).size, 0);
});

test('a shared week still to come counts once as remaining', () => {
  const season = [...ordinary, pick(4, 1990, 'jamie', 'upcoming'), pick(4, 1991, 'nick', 'upcoming')];
  assert.deepEqual(countWeeks(season), { completed: 3, upcoming: 1 });
});

test('half of a shared week done is a completed week, not a remaining one', () => {
  const season = [...ordinary, pick(4, 1990, 'jamie'), pick(4, 1991, 'nick', 'upcoming')];
  assert.deepEqual(countWeeks(season), { completed: 4, upcoming: 0 });
});

test('grouping by year is unchanged', () => {
  assert.deepEqual(groupByYear(ordinary).map(([y]) => y), [1990, 1991, 1992]);
});

// ── 2027: three pickers, three weeks a year, working backwards ───────

const season2027 = [
  pick(1, 1999, 'chris'), pick(2, 1999, 'nick'), pick(3, 1999, 'jamie'),
  pick(4, 1998, 'jamie', 'upcoming'), pick(5, 1998, 'nick', 'upcoming'), pick(6, 1998, 'chris', 'upcoming'),
  pick(52, 2027, 'chris', 'upcoming'), pick(52, 2027, 'jamie', 'upcoming'), pick(52, 2027, 'nick', 'upcoming'),
];

test('three weeks in a row for one year are not second chances', () => {
  assert.equal(secondChances(season2027).size, 0);
});

test('a year that comes back after another year is a second chance', () => {
  const back = pick(7, 1999, 'nick');
  assert.deepEqual([...secondChances([...season2027, back])], [back.id]);
});

test('this week and next are the next two weeks still to come', () => {
  const { thisWeek, nextWeek } = pickingOrder(season2027);
  assert.deepEqual(thisWeek.map(s => s.contributor.slug), ['jamie']);
  assert.deepEqual(nextWeek.map(s => s.contributor.slug), ['nick']);
});

test('a shared week names everyone in it, and the end of a season names no one', () => {
  const lastTwo = season2027.filter(s => s.week >= 6);
  const { thisWeek, nextWeek } = pickingOrder(lastTwo);
  assert.deepEqual(thisWeek.map(s => s.contributor.slug), ['chris']);
  assert.deepEqual(nextWeek.map(s => s.contributor.slug).sort(), ['chris', 'jamie', 'nick']);
  assert.deepEqual(pickingOrder(ordinary), { thisWeek: [], nextWeek: [] });
});

// ── picked ahead, kept hidden ─────────────────────────────────────────

test('an upcoming week with an album chosen is sealed; an empty one and a played one are not', () => {
  const ahead = { ...pick(10, 1993, 'jamie', 'upcoming'), album: 'Siamese Dream', artist: 'The Smashing Pumpkins' };
  assert.equal(isSealed(ahead), true);
  assert.equal(isSealed({ ...pick(11, 1993, 'nick', 'upcoming'), album: '', artist: '' }), false);
  assert.equal(isSealed({ ...ahead, status: 'completed' }), false);
});
