// L052-object-union: object.union and object.union_n, the recursive merge (DESIGN.md "Leaves").

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: [], query, ...extra });
const bound = (query, value) =>
  `[{"bindings":{"x":${value}},"expressions":[{"text":${JSON.stringify(query)},"value":true}]}]`;

test('disjoint and empty objects merge plainly', () => {
  assert.equal(run('x := object.union({}, {})'), bound('x := object.union({}, {})', '{}'));
  assert.equal(run('x := object.union({"a": 1}, {"b": 2})'),
    bound('x := object.union({"a": 1}, {"b": 2})', '{"a":1,"b":2}'));
  assert.equal(run('x := object.union({}, {"a": {"b": 1}})'),
    bound('x := object.union({}, {"a": {"b": 1}})', '{"a":{"b":1}}'));
});

test('object against object merges recursively, right wins every other conflict', () => {
  const q = 'x := object.union({"a": {"b": 1, "c": 2}}, {"a": {"b": 9, "d": 3}})';
  assert.equal(run(q), bound(q, '{"a":{"b":9,"c":2,"d":3}}'));
  assert.equal(run('x := object.union({"a": 1}, {"a": 2})'), bound('x := object.union({"a": 1}, {"a": 2})', '{"a":2}'));
  assert.equal(run('x := object.union({"a": {"b": 1}}, {"a": null})'),
    bound('x := object.union({"a": {"b": 1}}, {"a": null})', '{"a":null}'));
  assert.equal(run('x := object.union({"a": [1]}, {"a": [2]})'),
    bound('x := object.union({"a": [1]}, {"a": [2]})', '{"a":[2]}'));
  const deep = 'x := object.union({"a": {"b": {"c": 1}, "e": 1}}, {"a": {"b": "foo", "b1": "bar"}, "d": 7})';
  assert.equal(run(deep), bound(deep, '{"a":{"b":"foo","b1":"bar","e":1},"d":7}'));
});

test('keys of any value merge by value equality', () => {
  const q = 'x := object.union({[1, 2]: "a"}, {[1, 2]: "b", {3}: "c"})';
  assert.equal(run(q), bound(q, '{"[1,2]":"b","[3]":"c"}'));
});

test('object.union_n folds left to right, empty array is the empty object', () => {
  assert.equal(run('x := object.union_n([])'), bound('x := object.union_n([])', '{}'));
  const q = 'x := object.union_n([{"a": 1}, {"a": {"b": 2}}, {"a": {"c": 3}}])';
  assert.equal(run(q), bound(q, '{"a":{"b":2,"c":3}}'));
  const conflict = 'x := object.union_n([{"foo": "bar"}, {"foo": "baz"}])';
  assert.equal(run(conflict), bound(conflict, '{"foo":"baz"}'));
});

test('wrong operand types are eval_type_error in OPA words', () => {
  assert.throws(
    () => run('x := object.union(input.a, {"b": 2})', { input: '{"a": [1]}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'object.union: operand 1 must be object but got array',
  );
  assert.throws(
    () => run('x := object.union({"a": 1}, input.b)', { input: '{"b": "s"}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'object.union: operand 2 must be object but got string',
  );
  assert.throws(
    () => run('x := object.union_n(input)', { input: '[{"foo": 1}, "baz"]', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'object.union_n: operand 1 must be array of objects but got array containing string',
  );
  // Non-strict, a builtin error only leaves the call undefined.
  assert.equal(run('x := object.union_n([{}, "baz"])'), '[]');
});
