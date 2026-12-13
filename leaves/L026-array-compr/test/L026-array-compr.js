// L026-array-compr: array comprehensions `[t | body]`. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, ...extra });
const bindings = (query, extra) => JSON.parse(run(query, extra)).map((row) => row.bindings ?? {});

test('elements from the body, one per way it holds, duplicates kept', () => {
  assert.deepEqual(bindings('x = [v | v := [3, 1, 3][_]]'), [{ x: [3, 1, 3] }]);
  assert.deepEqual(bindings('x = [v | data.a[_] = v]', { data: '{"a":[1,2,3,4]}' }), [{ x: [1, 2, 3, 4] }]);
  assert.deepEqual(bindings('x = [1 | true]'), [{ x: [1] }]);
  assert.deepEqual(bindings('x = [v | false]'), [{ x: [] }]);
  assert.deepEqual(bindings('x = [[a, b] | a := [1, 2][_]; b := [3, 4][_]]'),
    [{ x: [[1, 3], [1, 4], [2, 3], [2, 4]] }]);
});

test('capture: the body sees variables bound around it, and binds nothing outside', () => {
  assert.deepEqual(bindings('y = 1; x = [y | y = 1]'), [{ x: [1], y: 1 }]);
  assert.deepEqual(bindings('y = 1; x = [y | y = 2]'), [{ x: [], y: 1 }]);
  assert.deepEqual(bindings('a := 5; x = [a | true]'), [{ a: 5, x: [5] }]);
  assert.deepEqual(bindings('x = [y | y := 2]; y = 3'), [{ x: [2], y: 3 }]);
});

test('nested comprehensions', () => {
  assert.deepEqual(bindings('x = [ys | ys := [z | z := [1, 2][_]]]'), [{ x: [[1, 2]] }]);
  assert.deepEqual(bindings('x = [y | xs := [z | z := data.a[_]]; y := xs[_]]', { data: '{"a":[1,2,3]}' }),
    [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('x = [[y | y := a[_]] | a := [[1, 2], [3]][_]]'), [{ x: [[1, 2], [3]] }]);
});

test('undefined head term contributes no element', () => {
  assert.deepEqual(bindings('x = [input.missing | true]', { input: '{}' }), [{ x: [] }]);
  assert.deepEqual(bindings('x = [v | v := input[_]]', { input: '[1,null,2]' }), [{ x: [1, null, 2] }]);
  assert.deepEqual(bindings('x = [_ | true]'), [{ x: [] }]);
  assert.deepEqual(bindings('x = [1 | input]'), [{ x: [] }]);
});

test('as a term: indexed, embedded, unified', () => {
  assert.deepEqual(bindings('x = [v | v := [10, 20][_]][1]'), [{ x: 20 }]);
  assert.deepEqual(bindings('xs = {[v | v := [1, 2][_]]}'), [{ xs: [[1, 2]] }]);
  assert.deepEqual(bindings('[foo] = [v | v := 1]'), [{ foo: 1 }]);
  assert.deepEqual(bindings('x = [v | v := 1]; x = [1]'), [{ x: [1] }]);
  assert.deepEqual(bindings('x = [v | v := 1]; x = [2]'), []);
});

test('in rule heads and bodies', () => {
  const modules = ['package test\n\np := [x | x := data.a[_]]\n\nq contains i if {\n\txs = [x | x = data.a[_]]\n\txs[i] > 2\n}\n'];
  assert.deepEqual(bindings('data.test.p = x', { modules, data: '{"a":[1,2,3]}' }), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('data.test.q = x', { modules, data: '{"a":[1,2,3]}' }), [{ x: [2] }]);
});

test('empty body is a parse error; a list after | stays the or operator', () => {
  assert.throws(() => run('x = [1 | ]'), (err) => err.code === 'rego_parse_error');
  // `[1 | 2, 3]` is a list whose first element is `1 | 2`, not a comprehension (the or itself is L049's).
  assert.throws(() => run('x = [1 | 2, 3]'), (err) => err.code === 'rego_type_error');
});
