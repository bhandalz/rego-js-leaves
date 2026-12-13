// L046-sort: `sort` over arrays and sets in OPA's total order. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, input: '{}', ...extra });
const bound = (query, extra) => JSON.parse(run(query, extra)).map((row) => row.bindings);

test('arrays sort ascending, duplicates kept, output argument binds', () => {
  assert.deepEqual(bound('x := sort([4, 3, 2, 1])'), [{ x: [1, 2, 3, 4] }]);
  assert.deepEqual(bound('sort([4, 3, 2, 1], x)'), [{ x: [1, 2, 3, 4] }]);
  assert.deepEqual(bound('x := sort([2, 1, 2, 1])'), [{ x: [1, 1, 2, 2] }]);
  assert.deepEqual(bound('x := sort([])'), [{ x: [] }]);
  assert.deepEqual(bound('x := sort([3.5, 3, 3.25, -2.5, 3.50, 1e0, 0.5])'),
    [{ x: [-2.5, 0.5, 1, 3, 3.25, 3.5, 3.5] }]);
  assert.deepEqual(bound('x := sort(["b", "a", "A", ""])'), [{ x: ['', 'A', 'a', 'b'] }]);
});

test('sets answer their elements as a sorted array', () => {
  assert.deepEqual(bound('x := sort({1, 2, 3, 4})'), [{ x: [1, 2, 3, 4] }]);
  assert.deepEqual(bound('x := sort({3, 1, 2, 1})'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bound('x := sort(set())'), [{ x: [] }]);
  assert.deepEqual(bound('x := sort({[2], [1], "a", null})'), [{ x: [null, 'a', [1], [2]] }]);
});

test('the total order across types: null < boolean < number < string < array < object < set', () => {
  assert.deepEqual(bound('x := sort([{}, [], "a", 1, true, null, false])'),
    [{ x: [null, false, true, 1, 'a', [], {}] }]);
  // an object sorts before a set; the set prints as its sorted elements
  assert.deepEqual(bound('x := sort([{1}, {"a": 1}])'), [{ x: [{ a: 1 }, [1]] }]);
  assert.deepEqual(bound('x := sort([[2], [1, 9], [1], []])'), [{ x: [[], [1], [1, 9], [2]] }]);
  assert.deepEqual(bound('x := sort([{"b": 1}, {"a": 9}, {}])'), [{ x: [{}, { a: 9 }, { b: 1 }] }]);
});

test('operand refusals in OPA words; strictness is the evaluator\u2019s', () => {
  // a literal of the wrong type is refused at compile time by the catalogue, as in OPA
  assert.throws(() => run('x := sort("abc")'), (err) => {
    assert.deepEqual([err.code, err.message], ['rego_type_error', 'sort: invalid argument(s)']);
    return true;
  });
  // a runtime wrong type: undefined non-strict, eval_type_error strict
  assert.deepEqual(bound('x := sort(input.xs)', { input: '{"xs":{}}' }), []);
  assert.throws(() => run('x := sort(input.xs)', { input: '{"xs":"no"}', strict: true }), (err) => {
    assert.deepEqual([err.code, err.message],
      ['eval_type_error', 'sort: operand 1 must be one of {array, set} but got string']);
    return true;
  });
  // an undefined operand stays undefined, even strict
  assert.deepEqual(bound('x := sort(input.zzz)', { strict: true }), []);
});
