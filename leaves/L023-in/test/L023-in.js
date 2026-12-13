// L023-in: membership `x in xs` and `k, v in xs` (DESIGN.md "The parser" and "Evaluation").
// Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const input = '{"xs":[1,2,3],"o":{"a":1,"b":2},"s":"foo"}';
const run = (query) => rego({ query, input });
const bindings = (query) => JSON.parse(run(query)).map((row) => JSON.stringify(row.bindings ?? {}));

test('ground membership is a boolean, over any value', () => {
  assert.deepEqual(bindings('1 in [1, 2]'), ['{}']);
  assert.deepEqual(bindings('1 in [2]'), []);
  assert.deepEqual(bindings('x := 1 in [2]'), ['{"x":false}']);
  assert.deepEqual(bindings('x := 1 in {1, 2}'), ['{"x":true}']);
  assert.deepEqual(bindings('x := 1 in {"a": 1}'), ['{"x":true}']);
  assert.deepEqual(bindings('x := "a" in {"a": 1}'), ['{"x":false}']);
  assert.deepEqual(bindings('x := 1 in "foo"'), ['{"x":false}']);
  assert.deepEqual(bindings('x := 1 in 5'), ['{"x":false}']);
  assert.deepEqual(bindings('x := 1 in null'), ['{"x":false}']);
  assert.deepEqual(bindings('x := [1, 2] in [[1, 2]]'), ['{"x":true}']);
  assert.deepEqual(bindings('x := 1.0 in [1]'), ['{"x":true}']);
  assert.deepEqual(bindings('x := 1 in input.missing'), []);
});

test('ground key/value membership', () => {
  assert.deepEqual(bindings('"a", 1 in {"a": 1}'), ['{}']);
  assert.deepEqual(bindings('x := ("a", 2 in {"a": 1})'), ['{"x":false}']);
  assert.deepEqual(bindings('1, "two" in ["one", "two"]'), ['{}']);
  assert.deepEqual(bindings('x := (1.0, "two" in ["one", "two"])'), ['{"x":true}']);
  assert.deepEqual(bindings('"foo", "foo" in {"foo", "bar"}'), ['{}']);
  assert.deepEqual(bindings('x := ("foo", "bar" in {"foo", "bar"})'), ['{"x":false}']);
  assert.deepEqual(bindings('x := (1, "foo" in 1)'), ['{"x":false}']);
});

test('an unbound member iterates and binds', () => {
  assert.deepEqual(bindings('x in [1, 2]'), ['{"x":1}', '{"x":2}']);
  assert.deepEqual(bindings('x in [1, 1]'), ['{"x":1}', '{"x":1}']);
  assert.deepEqual(bindings('x in {2, 1}'), ['{"x":1}', '{"x":2}']);
  assert.deepEqual(bindings('x in {"b": 2, "a": 1}'), ['{"x":1}', '{"x":2}']);
  assert.deepEqual(bindings('x in input.xs'), ['{"x":1}', '{"x":2}', '{"x":3}']);
  assert.deepEqual(bindings('x in []'), []);
  assert.deepEqual(bindings('x in 5'), []);
  assert.deepEqual(bindings('x in input.missing'), []);
  assert.deepEqual(bindings('[a, b] in [[1, 2], [3]]'), ['{"a":1,"b":2}']);
  assert.deepEqual(bindings('{"a": a} in [{"a": 1, "b": 2}, {"a": 3}]'), ['{"a":3}']);
  assert.deepEqual(bindings('y := x in [7, 8]'), ['{"x":7,"y":true}', '{"x":8,"y":true}']);
  assert.deepEqual(bindings('x in [1, 2]; x > 1'), ['{"x":2}']);
});

test('unbound key and value iterate pairs', () => {
  assert.deepEqual(bindings('k, v in [10, 20]'), ['{"k":0,"v":10}', '{"k":1,"v":20}']);
  assert.deepEqual(bindings('k, v in {"b": 2, "a": 1}'), ['{"k":"a","v":1}', '{"k":"b","v":2}']);
  assert.deepEqual(bindings('k, v in {"b", "a"}'), ['{"k":"a","v":"a"}', '{"k":"b","v":"b"}']);
  assert.deepEqual(bindings('"a", v in {"a": 1, "b": 2}'), ['{"v":1}']);
  assert.deepEqual(bindings('k, 2 in {"a": 1, "b": 2}'), ['{"k":"b"}']);
  assert.deepEqual(bindings('k, v in {1: "a", [2]: "b"}'), ['{"k":1,"v":"a"}', '{"k":[2],"v":"b"}']);
  assert.deepEqual(bindings('k, v in 5'), []);
  assert.deepEqual(bindings('_, v in {"a": 1}'), ['{"v":1}']);
});

test('nesting and precedence', () => {
  assert.deepEqual(bindings('1, 2 in [2] in [false, true]'), ['{}']);
  assert.deepEqual(bindings('(0, 2 in [2]) in [true]'), ['{}']);
  assert.deepEqual(bindings('"foo", (2 in {"bar": 2}) in {"foo": true}'), ['{}']);
  assert.deepEqual(bindings('{1, 2} in [{1, 2}] in [true]'), ['{}']);
  assert.deepEqual(bindings('x := [1, 1 in [2]]'), ['{"x":[1,false]}']);
  assert.deepEqual(bindings('x := [(1, 1 in [2])]'), ['{"x":[false]}']);
});

test('unsafe variables stay unsafe', () => {
  for (const query of ['x in ys', 'not x in [1]', 'x in [y]']) {
    assert.throws(() => run(query), (err) => err.code === 'rego_unsafe_var_error', query);
  }
});
