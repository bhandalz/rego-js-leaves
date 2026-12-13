// L047-array-concat-slice: array.concat, array.slice (DESIGN.md "Leaves").
// Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, opts = {}) => rego({ query, ...opts });
const value = (query, opts) => JSON.parse(run(`x = ${query}`, opts))[0]?.bindings.x;

function strictError(query, code, message) {
  // Through data, so the operand reaches the builtin at run time (a literal would be a compile error).
  assert.throws(() => run(`x = ${query}`, { strict: true, data: '{"v": 1, "s": "foo", "o": {}, "f": 1.5}' }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('array.concat: elements in order, empties, nesting kept whole', () => {
  assert.deepEqual(value('array.concat([1, 2], [3, 4])'), [1, 2, 3, 4]);
  assert.deepEqual(value('array.concat([], [])'), []);
  assert.deepEqual(value('array.concat([], [1])'), [1]);
  assert.deepEqual(value('array.concat([1], [])'), [1]);
  assert.deepEqual(value('array.concat([[1], {"a": 2}], [{3}, null, "x"])'), [[1], { a: 2 }, [3], null, 'x']);
  assert.deepEqual(value('array.concat(array.concat([1], [2]), [3])'), [1, 2, 3]);
});

test('array.concat: operand types, first operand checked first', () => {
  strictError('array.concat(data.o, [3, 4])', 'eval_type_error', 'array.concat: operand 1 must be array but got object');
  strictError('array.concat([1, 2], data.o)', 'eval_type_error', 'array.concat: operand 2 must be array but got object');
  strictError('array.concat(data.s, data.v)', 'eval_type_error', 'array.concat: operand 1 must be array but got string');
  assert.equal(run('x = array.concat(data.o, [1])', { data: '{"o": {}}' }), '[]');
});

test('array.slice: ordinary ranges', () => {
  assert.deepEqual(value('array.slice([1, 2, 3, 4, 5], 1, 3)'), [2, 3]);
  assert.deepEqual(value('array.slice([1, 2, 3], 0, 0)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3], 0, 3)'), [1, 2, 3]);
  assert.deepEqual(value('array.slice([1, 2, 3], 2, 3)'), [3]);
  assert.deepEqual(value('array.slice([1, 2, 3], 3, 3)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3], 1.0, 2e0)'), [2]);
});

test('array.slice: indices clamp, never count from the end', () => {
  assert.deepEqual(value('array.slice([1, 2, 3, 4, 5], -4, -1)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3, 4, 5], 4, 1)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3, 4, 5], -1, 2)'), [1, 2]);
  assert.deepEqual(value('array.slice([1, 2, 3, 4, 5], 3, 6)'), [4, 5]);
  assert.deepEqual(value('array.slice([], 1000, 2000)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3], 1000, 2000)'), []);
  assert.deepEqual(value('array.slice([1, 2, 3], -1000, 1000)'), [1, 2, 3]);
  assert.deepEqual(value('array.slice([1, 2, 3], 0, 1e30)'), [1, 2, 3]);
  assert.deepEqual(value('array.slice([1, 2, 3], -1e30, 2)'), [1, 2]);
});

test('array.slice: operand types and fractional indices', () => {
  strictError('array.slice(data.o, 0, 1)', 'eval_type_error', 'array.slice: operand 1 must be array but got object');
  strictError('array.slice([1], data.s, 1)', 'eval_type_error', 'array.slice: operand 2 must be number but got string');
  strictError('array.slice([1], 0, data.s)', 'eval_type_error', 'array.slice: operand 3 must be number but got string');
  strictError('array.slice([1, 2], data.f, 2)', 'eval_type_error',
    'array.slice: operand 2 must be integer number but got floating-point number');
  strictError('array.slice([1, 2], 0, data.f)', 'eval_type_error',
    'array.slice: operand 3 must be integer number but got floating-point number');
  assert.equal(run('x = array.slice(data.o, 0, 1)', { data: '{"o": {}}' }), '[]');
});
