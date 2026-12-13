// L050-object-get-keys: object.get (a key or a path), object.keys. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, opts = {}) => rego({ query, ...opts });
const bindings = (query, opts) => JSON.parse(run(query, opts)).map((row) => row.bindings ?? {});

test('object.get with a single key', () => {
  assert.deepEqual(bindings('x := object.get({"a": "b"}, "a", "c")'), [{ x: 'b' }]);
  assert.deepEqual(bindings('x := object.get({"a": "b"}, "c", "c")'), [{ x: 'c' }]);
  assert.deepEqual(bindings('x := object.get({1: 2}, 1.0, 3)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({[1, 2]: 3}, [[1, 2]], 4)'), [{ x: 3 }]);
  assert.deepEqual(bindings('x := object.get({{"a"}: 3}, [{"a"}], 4)'), [{ x: 3 }]);
  assert.deepEqual(bindings('x := object.get({}, null, "d")'), [{ x: 'd' }]);
  assert.deepEqual(bindings('x := object.get({null: 1}, null, "d")'), [{ x: 1 }]);
});

test('object.get with a path', () => {
  assert.deepEqual(bindings('x := object.get({"a": 1}, [], 2)'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.get({"a": {"b": {"c": 1}}}, ["a", "b", "c"], 2)'), [{ x: 1 }]);
  assert.deepEqual(bindings('x := object.get({"a": {"b": 1}}, ["b", "a"], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": [10, 20]}, ["a", 1], 2)'), [{ x: 20 }]);
  assert.deepEqual(bindings('x := object.get({"a": [10, 20]}, ["a", 2], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": [10, 20]}, ["a", -1], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": [10, 20]}, ["a", 0.5], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": [10, 20]}, ["a", "0"], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": "s"}, ["a", "b"], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": {1, 2}}, ["a", 1], 2)'), [{ x: 2 }]);
  assert.deepEqual(bindings('x := object.get({"a": null}, ["a"], 2)'), [{ x: null }]);
});

test('object.keys answers the set of keys', () => {
  assert.deepEqual(bindings('x := object.keys({"b": 2, "a": 1})'), [{ x: ['a', 'b'] }]);
  assert.deepEqual(bindings('x := object.keys({})'), [{ x: [] }]);
  assert.deepEqual(bindings('x := object.keys({1: 1, "a": 2, null: 3, true: 4})'), [{ x: [null, true, 1, 'a'] }]);
  assert.deepEqual(bindings('x := object.keys({{"a"}: 1, ["b"]: 2})'), [{ x: [['b'], ['a']] }]);
});

test('non-object operand 1 is refused in OPA words, strict only', () => {
  const opts = { input: '{"obj":"object"}', strict: true };
  assert.throws(() => run('x := object.get(input.obj, ["a"], 2)', opts), (err) => {
    assert.deepEqual([err.code, err.message], ['eval_type_error', 'object.get: operand 1 must be object but got string']);
    return true;
  });
  assert.throws(() => run('x := object.keys(input.obj)', opts), (err) => {
    assert.deepEqual([err.code, err.message], ['eval_type_error', 'object.keys: operand 1 must be object but got string']);
    return true;
  });
  assert.deepEqual(bindings('x := object.get(input.obj, "a", 2)', { input: '{"obj":"object"}' }), []);
  assert.deepEqual(bindings('x := object.keys(input.obj)', { input: '{"obj":[1]}' }), []);
});

test('output argument form', () => {
  assert.deepEqual(bindings('object.get({"a": 1}, "a", 2, x)'), [{ x: 1 }]);
  assert.deepEqual(bindings('object.keys({"a": 1}, x)'), [{ x: ['a'] }]);
});
