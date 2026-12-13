// L045-min-max: `max`, `min` over arrays and sets (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's:
// the greatest / least element under the total order of values, undefined for an empty array or set.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bindings = (query, extra = {}) =>
  JSON.parse(rego({ query, ...extra })).map((row) => JSON.stringify(row.bindings ?? {}));

test('arrays and sets of numbers', () => {
  assert.deepEqual(bindings('x := max([1, 2, 3, 4])'), ['{"x":4}']);
  assert.deepEqual(bindings('x := min([3, 2, 1, 4, 6, -7, 10])'), ['{"x":-7}']);
  assert.deepEqual(bindings('x := max({1, 2, 3, 4})'), ['{"x":4}']);
  assert.deepEqual(bindings('x := min({1, 2, 3, 4})'), ['{"x":1}']);
  assert.deepEqual(bindings('x := min([1, 2, 1, 3, 4])'), ['{"x":1}']);
  assert.deepEqual(bindings('x := max([5])'), ['{"x":5}']);
  assert.deepEqual(bindings('max([1, 2], x)'), ['{"x":2}']);
  assert.deepEqual(bindings('max([1, 2], 3)'), []);
  assert.deepEqual(bindings('x := max(input)', { input: '[3, 1, 2]' }), ['{"x":3}']);
  // Exact number comparison past float64 precision.
  assert.match(rego({ query: 'x := max([9007199254740993, 9007199254740992])' }), /"x":9007199254740993/);
  assert.deepEqual(bindings('x := min([0.1, 0.10000000000000000001])'), ['{"x":0.1}']);
});

test('the total order across types', () => {
  assert.deepEqual(bindings('x := max([null, false, true, 1, "a", [1], {"a": 1}, {1}])'), ['{"x":[1]}']);
  assert.deepEqual(bindings('x := min([null, false, true, 1, "a"])'), ['{"x":null}']);
  assert.deepEqual(bindings('x := max([false, true])'), ['{"x":true}']);
  assert.deepEqual(bindings('x := max(["a", "b", "aa"])'), ['{"x":"b"}']);
  assert.deepEqual(bindings('x := max([[1, 2], [1, 3], [2]])'), ['{"x":[2]}']);
  assert.deepEqual(bindings('x := min([{"b": 1}, {"a": 9}])'), ['{"x":{"a":9}}']);
  assert.deepEqual(bindings('x := max({{1}, {1, 2}, {2}})'), ['{"x":[2]}']);
});

test('equal elements: the first spelling stands', () => {
  // Raw output, since JSON.parse would erase the 1.0 / 1 distinction.
  assert.match(rego({ query: 'x := max([1.0, 1])' }), /"x":1\.0/);
  assert.match(rego({ query: 'x := max([1, 1.0])' }), /"x":1[,}]/);
  assert.match(rego({ query: 'x := min([1.0, 1])' }), /"x":1\.0/);
});

test('empty array or set is undefined', () => {
  assert.deepEqual(bindings('x := max([])'), []);
  assert.deepEqual(bindings('x := max(set())'), []);
  assert.deepEqual(bindings('x := min([])'), []);
  assert.deepEqual(bindings('x := min(set())'), []);
  assert.deepEqual(bindings('x := [max([])]'), []);
  assert.deepEqual(bindings('x := {"a": min([])}'), []);
  assert.deepEqual(bindings('max([], x)'), []);
});

test('a non-collection operand is refused in OPA words', () => {
  for (const [input, got] of [['"abc"', 'string'], ['{"a": 1}', 'object'], ['5', 'number'], ['null', 'null'], ['true', 'boolean']]) {
    assert.throws(
      () => rego({ query: 'x := max(input)', input, strict: true }),
      (err) => {
        assert.deepEqual([err.name, err.code, err.message],
          ['RegoError', 'eval_type_error', `max: operand 1 must be one of {array, set} but got ${got}`]);
        return true;
      },
    );
    // Non-strict: the call is undefined instead.
    assert.deepEqual(bindings('x := max(input)', { input }), []);
  }
  assert.throws(
    () => rego({ query: 'x := min(input)', input: '"abc"', strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'min: operand 1 must be one of {array, set} but got string',
  );
});
