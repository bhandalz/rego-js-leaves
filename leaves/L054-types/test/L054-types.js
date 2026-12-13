// L054-types: is_array, is_boolean, is_null, is_number, is_object, is_set, is_string, type_name
// (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's: every operand type is accepted, a mismatch is
// `false`, and type_name answers the OPA type name.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const input = '{"n":null,"b":false,"num":-0.5,"s":"","arr":[],"obj":{},"nested":{"a":[1,{"k":[2]}]}}';
const run = (query, strict = false) => rego({ query, input, strict });
const bindings = (query, strict) => JSON.parse(run(query, strict)).map((row) => row.bindings ?? {});

test('type_name of every type', () => {
  assert.deepEqual(bindings('x := type_name(null)'), [{ x: 'null' }]);
  assert.deepEqual(bindings('x := type_name(true)'), [{ x: 'boolean' }]);
  assert.deepEqual(bindings('x := type_name(false)'), [{ x: 'boolean' }]);
  assert.deepEqual(bindings('x := type_name(100)'), [{ x: 'number' }]);
  assert.deepEqual(bindings('x := type_name(-42.0)'), [{ x: 'number' }]);
  assert.deepEqual(bindings('x := type_name("Hello")'), [{ x: 'string' }]);
  assert.deepEqual(bindings('x := type_name([1, 2, 3])'), [{ x: 'array' }]);
  assert.deepEqual(bindings('x := type_name({"a": 1})'), [{ x: 'object' }]);
  assert.deepEqual(bindings('x := type_name({1, 2, 3})'), [{ x: 'set' }]);
  // Empty collections and values arriving through input keep their type.
  assert.deepEqual(bindings('x := type_name(input.arr)'), [{ x: 'array' }]);
  assert.deepEqual(bindings('x := type_name(input.obj)'), [{ x: 'object' }]);
  assert.deepEqual(bindings('x := type_name(input.n)'), [{ x: 'null' }]);
  assert.deepEqual(bindings('x := type_name(input.s)'), [{ x: 'string' }]);
  assert.deepEqual(bindings('x := type_name(input.nested.a[1].k)'), [{ x: 'array' }]);
});

test('each is_* holds for its own type only', () => {
  const values = {
    null: 'null',
    boolean: 'true',
    number: '1.5',
    string: '"s"',
    array: '[1]',
    object: '{"a": 1}',
    set: '{1}',
  };
  for (const [want, expr] of Object.entries(values)) {
    for (const name of Object.keys(values)) {
      assert.deepEqual(bindings(`x := is_${name}(${expr})`), [{ x: name === want }], `is_${name}(${expr})`);
    }
  }
});

test('output argument form binds and checks', () => {
  assert.deepEqual(bindings('is_number(0, x)'), [{ x: true }]);
  assert.deepEqual(bindings('is_number(null, x)'), [{ x: false }]);
  assert.deepEqual(bindings('type_name({1, 2}, x)'), [{ x: 'set' }]);
  assert.deepEqual(bindings('is_string("a", true)'), [{}]);
  assert.deepEqual(bindings('is_string(1, true)'), []);
  assert.deepEqual(bindings('is_string(1, false)'), [{}]);
  assert.deepEqual(bindings('type_name(1, "number")'), [{}]);
  assert.deepEqual(bindings('type_name(1, "string")'), []);
});

test('as a guard in a body: false filters, never errors', () => {
  assert.deepEqual(bindings('x := [1, "a", null, true][_]; is_number(x)'), [{ x: 1 }]);
  assert.deepEqual(bindings('x := input.nested; is_object(x)'), [{ x: { a: [1, { k: [2] }] } }]);
  // Strict mode changes nothing: no operand is refused.
  assert.deepEqual(bindings('x := is_array("not an array")', true), [{ x: false }]);
  assert.deepEqual(bindings('x := type_name(input.b)', true), [{ x: 'boolean' }]);
});

test('undefined operand stays undefined', () => {
  assert.deepEqual(bindings('x := is_number(input.zzz)'), []);
  assert.deepEqual(bindings('x := type_name(input.zzz)'), []);
  assert.deepEqual(bindings('is_null(input.zzz, x)'), []);
});
