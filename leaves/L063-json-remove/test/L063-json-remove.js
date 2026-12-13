// L063-json-remove: json.remove (DESIGN.md "Leaves"). String and array paths merged into one tree,
// whole-subtree removal where a path ends, arrays compacted, operand refusals in OPA's words.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: [], query, ...extra });
const x = (query, extra) => JSON.parse(run(`x := ${query}`, extra))[0].bindings.x;

test('string paths, shared roots, and a path that ends removes the whole subtree', () => {
  assert.deepEqual(
    x('json.remove({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, {"a/b/c", "e"})'),
    { a: { b: { d: 8 } } },
  );
  assert.deepEqual(x('json.remove({"a": {"b": 7}, "c": 1}, {"a", "a/b"})'), { c: 1 });
  assert.deepEqual(x('json.remove({"a": {"b": 7}, "c": 1}, {"a/b", "c"})'), { a: {} });
  assert.deepEqual(x('json.remove({"a": 7}, set())'), { a: 7 });
  assert.deepEqual(x('json.remove({}, {"a/b"})'), {});
});

test('array paths, mixed roots, and non-string segments matched by value', () => {
  assert.deepEqual(
    x('json.remove({"a": {"b": {"c": 7, "d": 8, "x": 0}}, "e": 9}, {"a/b/d", ["a", "b", "c"]})'),
    { a: { b: { x: 0 } }, e: 9 },
  );
  assert.deepEqual(x('json.remove({1: "a", "1": "b", 2: "c"}, {[1]})'), { 1: 'b', 2: 'c' });
  assert.deepEqual(x('json.remove({[1, 2]: "a", "k": "b"}, {[[1, 2]]})'), { k: 'b' });
});

test('arrays: numeric-string and number indices, compaction, nested removal', () => {
  assert.deepEqual(
    x('json.remove({"a": [{"b": 7, "c": 8}, {"d": 9}]}, {"a/0/b", "a/1"})'),
    { a: [{ c: 8 }] },
  );
  assert.deepEqual(x('json.remove({"a": [1, 2, 3]}, {["a", 0], "a/2"})'), { a: [2] });
  assert.deepEqual(x('json.remove({"a": ["b", "c", "d"]}, {"a/9"})'), { a: ['b', 'c', 'd'] });
});

test('missing keys and paths into scalars remove nothing; input is untouched', () => {
  assert.deepEqual(x('json.remove({"a": 7}, {"x/y", "a/b"})'), { a: 7 });
  const modules = ['package test\np := [json.remove(input, {"a"}), input]'];
  assert.equal(
    rego({ modules, query: 'x := data.test.p', input: '{"a": 1, "b": 2}' }),
    '[{"bindings":{"x":[{"b":2},{"a":1,"b":2}]},"expressions":[{"text":"x := data.test.p","value":true}]}]',
  );
});

test('operand refusals in OPA words, strict and non-strict', () => {
  assert.throws(
    () => run('x := json.remove(input.x, {"a"})', { input: '{"x": "foo"}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('json.remove: operand 1 must be object but got string'),
  );
  assert.throws(
    () => run('x := json.remove({"a": 1}, input.x)', { input: '{"x": "foo"}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('json.remove: operand 2 must be one of {set, array} but got string'),
  );
  assert.throws(
    () => run('x := json.remove({"a": 1}, input.x)', { input: '{"x": ["a", 1]}', strict: true }),
    (err) => err.code === 'eval_type_error' && err.message.includes(
      'json.remove: operand 2 must be one of {set, array} containing string paths or array of path segments but got number',
    ),
  );
  assert.equal(run('x := json.remove(input.x, {"a"})', { input: '{"x": 22}' }), '[]');
});
