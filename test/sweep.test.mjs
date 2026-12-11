import assert from 'node:assert/strict';
import { staleKeys } from '../helper/sweep.mjs';
const now = Date.now();
const old = (now - 3600e3).toString(36) + '-x1';
const fresh = (now - 1000).toString(36) + '-x2';
const running = (now - 3600e3).toString(36) + '-x3';
const keys = ['cfg', 'q.' + old, 'r.' + old, 'p.' + old, 'c.' + old + '.0', 'c.' + old + '.11', 'a.' + old,
  'c.' + fresh + '.0', 'a.' + fresh, 'c.' + running + '.2', 'a.' + running, 'test.click'];
const got = staleKeys(keys, new Set([running]), now).sort();
assert.deepEqual(got, ['a.' + old, 'c.' + old + '.0', 'c.' + old + '.11', 'p.' + old, 'q.' + old, 'r.' + old].sort());
console.log('ok sweep: stale q/r/p/c/a keys of a dead transfer are removed; fresh, running and other keys stay');
console.log('1 tests passed');
