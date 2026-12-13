// L028-object-compr: object comprehensions `{k: v | body}` and their key conflict (DESIGN.md "Leaves").
// Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, ...extra });
const bindings = (query, extra) => JSON.parse(run(query, extra)).map((row) => row.bindings ?? {});

test('entries from the body, one per way it holds', () => {
  assert.deepEqual(bindings('x = {k: v | v := [1, 2][_]; k := v}'), [{ x: { 1: 1, 2: 2 } }]);
  assert.deepEqual(bindings('x = {k: 1 | data.a[_] = k}', { data: '{"a":[1,2,3,4]}' }),
    [{ x: { 1: 1, 2: 1, 3: 1, 4: 1 } }]);
  assert.deepEqual(bindings('x = {k: v | input[_] = v; k := v}', { input: '[3,1,3]' }), [{ x: { 1: 1, 3: 3 } }]);
  assert.deepEqual(bindings('x = {"a": 1 | true}'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x = {k: v | false}'), [{ x: {} }]);
});

test('capture: the body sees variables bound around it, and binds nothing outside', () => {
  assert.deepEqual(bindings('y = 1; x = {"foo": y | y = 1}'), [{ x: { foo: 1 }, y: 1 }]);
  assert.deepEqual(bindings('y = 1; x = {"foo": y | y = 2}'), [{ x: {}, y: 1 }]);
  assert.deepEqual(bindings('a := 5; x = {k: a | k := "n"}'), [{ a: 5, x: { n: 5 } }]);
  assert.deepEqual(bindings('x = {k: v | y := 2; k := "a"; v := y}; y = 3'), [{ x: { a: 2 }, y: 3 }]);
});

test('nested comprehensions', () => {
  assert.deepEqual(
    bindings('x = {k: v | z = {i: q | i = data.b[q]}; k = z[v]}', { data: '{"b":{"v1":"hello","v2":"goodbye"}}' }),
    [{ x: { v1: 'hello', v2: 'goodbye' } }],
  );
  assert.deepEqual(bindings('x = {k: v | k := "a"; v := {i: j | i := "b"; j := 2}}'), [{ x: { a: { b: 2 } } }]);
});

test('undefined key or value contributes no entry', () => {
  assert.deepEqual(bindings('x = {k: v | k := "a"; v := input.missing}', { input: '{}' }), [{ x: {} }]);
  assert.deepEqual(bindings('x = {k: 1 | k := input.missing}', { input: '{}' }), [{ x: {} }]);
  assert.deepEqual(bindings('x = {_: 1 | true}'), [{ x: {} }]);
});

test('equal keys: same value is one entry, differing values conflict', () => {
  assert.deepEqual(bindings('x = {k: 1 | k := [1, 1][_]}'), [{ x: { 1: 1 } }]);
  assert.deepEqual(bindings('x = {k: v | k := [1, 1.0][_]; v := k}'), [{ x: { 1: 1 } }]);
  for (const query of [
    'x = {k: v | k := "a"; v := [1, 2][_]}',
    'x = {k: v | k := [1, 1.0][_]; v := ["a", "b"][_]}',
  ]) {
    assert.throws(() => run(query), (err) => {
      assert.deepEqual([err.name, err.code, err.message],
        ['RegoError', 'eval_conflict_error', 'object keys must be unique']);
      return true;
    });
  }
});

test('any value as a key, and the comprehension as a term', () => {
  assert.deepEqual(bindings('x = {[1, 2]: "a" | true}'), [{ x: { '[1,2]': 'a' } }]);
  assert.deepEqual(bindings('x = {{1, 2}: "a" | true}'), [{ x: { '[1,2]': 'a' } }]);
  assert.deepEqual(bindings('{k: 1 | k := "a"} = x'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x = {k: v | k := "a"; v := 1}["a"]'), [{ x: 1 }]);
});

test('an empty body is a parse error', () => {
  assert.throws(() => run('x = {k: v | }'), (err) => err.code === 'rego_parse_error');
});
