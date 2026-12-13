// L018-ref-heads: general ref heads (DESIGN.md "Rules and documents"). Expected outcomes are
// OPA v1.23.0's, as in examples/L018-ref-heads.json.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (module, query = 'data.test.p = x', extra = {}) => rego({ modules: [module], query, ...extra });
const bindings = (module, query, extra) => JSON.parse(run(module, query, extra)).map((r) => r.bindings ?? {});
const value = (module, query, extra) => bindings(module, query, extra)[0]?.x;

function conflict(module, query) {
  assert.throws(() => run(module, query), (err) => {
    assert.deepEqual([err.name, err.code], ['RegoError', 'eval_conflict_error']);
    return true;
  });
}

test('variables anywhere in a head build the nested object', () => {
  assert.deepEqual(value('package test\np[q].r := i if q := ["a", "b", "c"][i]'),
    { a: { r: 0 }, b: { r: 1 }, c: { r: 2 } });
  assert.deepEqual(value('package test\np[q][r] if q := ["a", "b", "c"][r]'),
    { a: { 0: true }, b: { 1: true }, c: { 2: true } });
  assert.deepEqual(value('package test\np[input.x].r := "foo"', 'data.test.p = x', { input: '{"x":"bar"}' }),
    { bar: { r: 'foo' } });
  assert.deepEqual(value('package test\np[q] := q if q := ["a", "b"][_]'), { a: 'a', b: 'b' });
  assert.deepEqual(bindings('package test\np[q][r] if q := ["a", "b", "c"][r]', 'data.test.p.b = x'),
    [{ x: { 1: true } }]);
});

test('contains leaves are sets, unioned with overlapping set rules', () => {
  const mod = `package test
p[q] contains r if {
  x := ["a", "b", "c"]
  q := x[_]
  r := x[_]
  q != r
}
p.b contains "foo"`;
  assert.deepEqual(value(mod), { a: ['b', 'c'], b: ['a', 'c', 'foo'], c: ['a', 'b'] });
  assert.deepEqual(bindings('package test\nas.foo contains "a"\nfoo.as contains "c"',
    'data.test.as.foo = x'), [{ x: ['a'] }]);
});

test('overlapping rules merge where they agree and conflict where they do not', () => {
  assert.deepEqual(value('package test\np[q].r := i if q := ["a", "b"][i]\np.a.r := 0'),
    { a: { r: 0 }, b: { r: 1 } });
  assert.deepEqual(value('package test\np[q].r.s := i if q := ["a"][i]\np.d.r := 3\np.e := 4'),
    { a: { r: { s: 0 } }, d: { r: 3 }, e: 4 });
  conflict('package test\np[q].r.s := i if q := ["a", "b", "b"][i]');
  conflict('package test\np[q].r.s := i if q := ["a"][i]\np.a.r := 42');
  conflict('package test\np[q].r := v if { q := "q"; v := {"s": {"t": 1}} }\np.q.r.s.t := 42');
  conflict('package test\np[q].r := v if { q := "q"; v := {"s": {"t": 1}} }\np.q.r.s.u := 42');
  conflict('package test\np[q].r := 1 if q := "a"\np[q].r := 2 if q := "a"');
});

test('no entry is the empty object; other rules read the built document', () => {
  assert.deepEqual(value('package test\np[q].r := 1 if { q := "a"; false }'), {});
  assert.deepEqual(bindings('package test\np[q].r := 1 if q := "a"\ns := data.test.p.a.r',
    'data.test.s = x'), [{ x: 1 }]);
  assert.deepEqual(bindings('package test\np[q].r := 1 if q := "a"', 'data.test.p[k].r = x'),
    [{ k: 'a', x: 1 }]);
  assert.deepEqual(bindings('package test\np[q].r := 1 if q := "a"', 'data.test.p.b = x'), []);
});
