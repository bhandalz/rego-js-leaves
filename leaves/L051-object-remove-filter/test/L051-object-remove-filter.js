// L051-object-remove-filter: `object.remove` and `object.filter` (DESIGN.md "Leaves"). Expected outcomes are
// OPA v1.23.0's: flat, top-level only — the second operand names keys (set/array elements, or an object's keys
// with its values ignored), keys may be any value, absent keys are no error.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, opts = {}) => rego({ query, ...opts });
const bindings = (query, opts) => JSON.parse(run(query, opts)).map((row) => row.bindings ?? {});

test('object.remove drops named top-level keys: set, array and object key forms', () => {
  assert.deepEqual(bindings('x := object.remove({"a": 1, "b": {"c": 3}, "d": 4}, {"b", "d"})'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.remove({"a": 1, "b": {"c": 3}, "d": 4}, ["d", "b", "b"])'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.remove({"a": 1, "b": {"c": 3}, "d": 4}, {"b": 1, "d": ""})'), [{ x: { a: 1 } }]);
  // Nested values in a keys object are ignored: the whole top-level key goes.
  assert.deepEqual(
    bindings('x := object.remove({"a": {"b": {"c": 2}}, "x": 123}, {"a": {"b": {"foo": "bar"}}})'),
    [{ x: { x: 123 } }],
  );
  assert.deepEqual(bindings('x := object.remove({"a": 1}, {"z"})'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.remove({}, {"a"})'), [{ x: {} }]);
  assert.deepEqual(bindings('x := object.remove({"a": 1}, set())'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.remove({"a": 1}, [])'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.remove({"a": 1}, {})'), [{ x: { a: 1 } }]);
});

test('object.filter keeps only named top-level keys: set, array and object key forms', () => {
  assert.deepEqual(
    bindings('x := object.filter({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, {"a"})'),
    [{ x: { a: { b: { c: 7, d: 8 } } } }],
  );
  assert.deepEqual(bindings('x := object.filter({"a": 1, "b": 2, "e": 9}, ["a", "e", "z"])'), [{ x: { a: 1, e: 9 } }]);
  assert.deepEqual(bindings('x := object.filter({"a": 1, "b": 2, "e": 9}, {"a": "foo", "e": ""})'), [{ x: { a: 1, e: 9 } }]);
  assert.deepEqual(bindings('x := object.filter({"a": 7}, set())'), [{ x: {} }]);
  assert.deepEqual(bindings('x := object.filter({}, {"a"})'), [{ x: {} }]);
});

test('keys may be any value, and equality is by value', () => {
  assert.deepEqual(bindings('x := object.remove({"a": 1, [[7]]: 2, {1, 2}: 3}, {[[7]], {2, 1}})'), [{ x: { a: 1 } }]);
  assert.deepEqual(bindings('x := object.filter({"a": 1, [[7]]: 2}, {[[7]]})'), [{ x: { '[[7]]': 2 } }]);
  assert.deepEqual(bindings('x := object.remove({1: "a", 1.0: "b", "1": "c"}, {1})'), [{ x: { 1: 'c' } }]);
  assert.deepEqual(bindings('x := object.filter({null: 1, true: 2}, [null])'), [{ x: { null: 1 } }]);
});

test('idempotent, and the input object is not mutated', () => {
  assert.deepEqual(
    bindings('o := {"a": 1, "b": 2}; x := object.remove(object.remove(o, {"a"}), {"a"}); y := o'),
    [{ o: { a: 1, b: 2 }, x: { b: 2 }, y: { a: 1, b: 2 } }],
  );
  assert.deepEqual(bindings('x := object.filter(object.filter({"a": 1, "b": 2}, {"a"}), {"a"})'), [{ x: { a: 1 } }]);
});

test('operand type errors are eval_type_error in OPA words; undefined when not strict', () => {
  // Values arrive via input so the compile-time catalogue check cannot see their types (a literal of the
  // wrong type is a rego_type_error instead, as in OPA); these are the runtime operand errors.
  const strictError = (query, input, message) => assert.throws(
    () => run(query, { strict: true, input }),
    (err) => err.name === 'RegoError' && err.code === 'eval_type_error' && err.message === message,
  );
  for (const [value, type] of [['[1]', 'array'], ['true', 'boolean'], ['1', 'number'], ['"s"', 'string'], ['null', 'null']]) {
    strictError('x := object.remove(input.x, {"a"})', `{"x": ${value}}`,
      `object.remove: operand 1 must be object but got ${type}`);
    strictError('x := object.filter(input.x, {"a"})', `{"x": ${value}}`,
      `object.filter: operand 1 must be object but got ${type}`);
  }
  for (const [value, type] of [['"a"', 'string'], ['true', 'boolean'], ['1', 'number'], ['null', 'null']]) {
    strictError('x := object.remove({"a": 1}, input.x)', `{"x": ${value}}`,
      `object.remove: operand 2 must be one of {object, set, array} but got ${type}`);
    strictError('x := object.filter({"a": 1}, input.x)', `{"x": ${value}}`,
      `object.filter: operand 2 must be one of {object, set, array} but got ${type}`);
  }
  assert.deepEqual(bindings('x := object.remove(input.x, {"a"})', { input: '{"x": [1]}' }), []);
  assert.deepEqual(bindings('x := object.filter({"a": 1}, input.x)', { input: '{"x": "a"}' }), []);
});
