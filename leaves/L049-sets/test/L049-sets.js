// L049-sets: `&`, `|`, intersection, union (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, strict = false) => rego({ query, strict });
const bindings = (query, strict) => JSON.parse(run(query, strict)).map((row) => row.bindings ?? {});

test('and / or infix', () => {
  assert.deepEqual(bindings('x := {1, 2, 3} & {2, 3, 4}'), [{ x: [2, 3] }]);
  assert.deepEqual(bindings('x := {1, 2} | {2, 3}'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('x := set() & {1}'), [{ x: [] }]);
  assert.deepEqual(bindings('x := set() | set()'), [{ x: [] }]);
  assert.deepEqual(bindings('x := {1, "a", [1], {"k": 1}} & {"a", [1], {"k": 1}, null}'), [{ x: ['a', [1], { k: 1 }] }]);
  assert.deepEqual(bindings('x := {{1, 2}, {3}} & {{2, 1}}'), [{ x: [[1, 2]] }]);
  assert.deepEqual(bindings('{1, 2} & {2} = {2}'), [{}]);
  assert.deepEqual(bindings('x := {1} | {2} & {2, 3}'), [{ x: [1, 2] }]);
});

test('intersection / union over a set of sets', () => {
  assert.deepEqual(bindings('x := intersection(set())'), [{ x: [] }]);
  assert.deepEqual(bindings('x := union(set())'), [{ x: [] }]);
  assert.deepEqual(bindings('x := intersection({{1, 2, 3}, {2, 3}, {3, 4}})'), [{ x: [3] }]);
  assert.deepEqual(bindings('x := union({{1, 2}, {2, 3}, set()})'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('intersection({{1, 2}, {2}}, x)'), [{ x: [2] }]);
  assert.deepEqual(bindings('union({{"a"}, {"b", "a"}}, x)'), [{ x: ['a', 'b'] }]);
  assert.deepEqual(bindings('x := intersection({{{1}, {2}}, {{2}, {3}}})'), [{ x: [[2]] }]);
});

test('operand type errors are undefined non-strict, thrown strict', () => {
  const withInput = (query, input, strict = false) =>
    JSON.parse(rego({ query, input: JSON.stringify(input), strict })).map((row) => row.bindings ?? {});
  assert.deepEqual(withInput('x := {1} & input', [1]), []);
  assert.deepEqual(withInput('x := input | {1}', 1), []);
  assert.deepEqual(withInput('x := intersection(input)', [1, 2]), []);
  assert.throws(() => withInput('x := {1} & input', [1], true), /and: operand 2 must be set but got array/);
  assert.throws(() => withInput('x := union(input)', 'a', true), /union: operand 1 must be set but got string/);
  // A set containing a non-set cannot arrive via JSON; build it in-query through a variable.
  assert.deepEqual(bindings('s := {1, {2}}; x := intersection(s)'), []);
  assert.throws(() => run('s := {1, {2}}; x := intersection(s)', true),
    /intersection: operand 1 must be set of sets but got set containing number/);
});
