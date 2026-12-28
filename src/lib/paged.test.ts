import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunks, readAll } from './paged.ts';

const table = (n: number) => Array.from({ length: n }, (_, i) => i);
const from = (rows: number[]) => async (a: number, b: number) => ({ data: rows.slice(a, b + 1), error: null });

test('a library past the cap comes back whole, once each', async () => {
  for (const n of [0, 999, 1000, 1001, 2350]) {
    assert.deepEqual(await readAll(from(table(n))), table(n));
  }
});

test('a page that fails is a failure, not a short list', async () => {
  const rows = table(1500);
  await assert.rejects(
    readAll(async (a, b) => (a ? { data: null, error: new Error('gone') } : { data: rows.slice(a, b + 1), error: null }))
  );
});

test('chunks lose nothing', () => {
  assert.deepEqual(chunks(table(250)).map(c => c.length), [100, 100, 50]);
  assert.deepEqual(chunks(table(250)).flat(), table(250));
  assert.deepEqual(chunks([]), []);
});
