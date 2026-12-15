import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countWeeks,
  groupByYear,
  nowPlaying,
  nowPlayingWeek,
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
