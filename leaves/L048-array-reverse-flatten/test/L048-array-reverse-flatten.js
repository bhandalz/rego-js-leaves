// L048-array-reverse-flatten: array.reverse, array.flatten. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const input = '{"xs":[1,[2,3],"s",{"a":1},null,true],"n":42,"o":{"a":1},"s":"abc","b":true,"z":null}';
const run = (query, strict = false) => rego({ query, input, strict });
const bindings = (query, strict) => JSON.parse(run(query, strict)).map((row) => row.bindings ?? {});

test('array.reverse reverses element order', () => {
  assert.deepEqual(bindings('x := array.reverse([1, 2, 3])'), [{ x: [3, 2, 1] }]);
  assert.deepEqual(bindings('x := array.reverse([])'), [{ x: [] }]);
  assert.deepEqual(bindings('x := array.reverse([1])'), [{ x: [1] }]);
  assert.deepEqual(bindings('x := array.reverse(input.xs)'), [{ x: [true, null, { a: 1 }, 's', [2, 3], 1] }]);
  assert.deepEqual(bindings('x := array.reverse(array.reverse([1, 2, 3]))'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('array.reverse([1, 2], x)'), [{ x: [2, 1] }]);
  assert.deepEqual(bindings('[3, 2, 1] = array.reverse([1, 2, 3])'), [{}]);
  assert.deepEqual(bindings('[1, 2, 3] = array.reverse([1, 2, 3])'), []);
});

test('array.flatten splices exactly one level', () => {
  assert.deepEqual(bindings('x := array.flatten([])'), [{ x: [] }]);
  assert.deepEqual(bindings('x := array.flatten([[1, 2], [3, 4], [5]])'), [{ x: [1, 2, 3, 4, 5] }]);
  assert.deepEqual(bindings('x := array.flatten([1, 2, [3]])'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('x := array.flatten([[[1], [2, 3, []]], [[4, 5]]])'), [{ x: [[1], [2, 3, []], [4, 5]] }]);
  assert.deepEqual(bindings('x := array.flatten([[], [[]]])'), [{ x: [[]] }]);
  assert.deepEqual(bindings('x := array.flatten(input.xs)'), [{ x: [1, 2, 3, 's', { a: 1 }, null, true] }]);
  // Sets, objects and strings are elements, never spread.
  assert.deepEqual(bindings('x := array.flatten([{1, 2}, [3]])'), [{ x: [[1, 2], 3] }]);
  assert.deepEqual(bindings('x := array.flatten(["ab", ["c"]])'), [{ x: ['ab', 'c'] }]);
  assert.deepEqual(bindings('array.flatten([[1], 2], x)'), [{ x: [1, 2] }]);
});

test('non-array operands are refused in OPA words', () => {
  for (const [name, ref, type] of [
    ['array.reverse', 'input.n', 'number'],
    ['array.reverse', 'input.o', 'object'],
    ['array.reverse', 'input.s', 'string'],
    ['array.flatten', 'input.n', 'number'],
    ['array.flatten', 'input.b', 'boolean'],
    ['array.flatten', 'input.z', 'null'],
  ]) {
    assert.throws(() => run(`x := ${name}(${ref})`, true), (err) => {
      assert.deepEqual([err.code, err.message], ['eval_type_error', `${name}: operand 1 must be array but got ${type}`]);
      return true;
    });
    // Non-strict: the call is simply undefined.
    assert.deepEqual(bindings(`x := ${name}(${ref})`), []);
  }
});

test('undefined operand stays undefined, even strict', () => {
  assert.deepEqual(bindings('x := array.reverse(input.zzz)', true), []);
  assert.deepEqual(bindings('x := array.flatten(input.zzz)', true), []);
});
