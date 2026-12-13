// L062-json-filter: json.filter (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's
// jsonfilter cases.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query) => JSON.parse(rego({ query })).map((row) => row.bindings?.x);

test('string paths keep only the named subtree', () => {
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, {"a/b/c"})'),
    [{ a: { b: { c: 7 } } }]);
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, {"a/b/c", "e"})'),
    [{ a: { b: { c: 7 } }, e: 9 }]);
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8}, "e": 9}}, {"a/b/c", "a/e"})'),
    [{ a: { b: { c: 7 }, e: 9 } }]);
  // A path that ends keeps the whole subtree, even beside a longer path through it.
  assert.deepEqual(run('x := json.filter({"a": {"b": 7}}, {"a", "a/b"})'), [{ a: { b: 7 } }]);
  assert.deepEqual(run('x := json.filter({"a": 7}, set())'), [{}]);
  assert.deepEqual(run('x := json.filter({}, {"a/b"})'), [{}]);
  assert.deepEqual(run('x := json.filter({"a": 7}, {"zzz"})'), [{}]);
  assert.deepEqual(run('x := json.filter({"a": 7}, {"a/b"})'), [{}]);
});

test('array paths and mixed roots', () => {
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, ["a/b/c", "e"])'),
    [{ a: { b: { c: 7 } }, e: 9 }]);
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8}}, "e": 9}, {["a", "b", "c"], ["e"]})'),
    [{ a: { b: { c: 7 } }, e: 9 }]);
  assert.deepEqual(run('x := json.filter({"a": {"b": {"c": 7, "d": 8, "x": 0}}, "e": 9}, {"a/b/d", ["a", "b", "c"]})'),
    [{ a: { b: { c: 7, d: 8 } } }]);
  // Idempotent: filtering the filtered object by the same paths changes nothing.
  assert.deepEqual(run('x := json.filter(json.filter({"a": {"b": 2, "c": 3}}, {"a/b"}), {"a/b"})'),
    [{ a: { b: 2 } }]);
});

test('arrays keep selected indices, compacted', () => {
  assert.deepEqual(run('x := json.filter({"a": [{"b": 7, "c": 8}, {"d": 9}]}, {"a/0/b", "a/1"})'),
    [{ a: [{ b: 7 }, { d: 9 }] }]);
  assert.deepEqual(run('x := json.filter({"a": [{"1": ["b", "c", "d"]}, {"x": "y"}]}, {"a/0/1/2"})'),
    [{ a: [{ 1: ['d'] }] }]);
  assert.deepEqual(run('x := json.filter({"a": [10, 20, 30]}, {"a/2", "a/0"})'), [{ a: [10, 30] }]);
  assert.deepEqual(run('x := json.filter({"a": [10, 20]}, {"a/5"})'), [{ a: [] }]);
  assert.deepEqual(run('x := json.filter({"a": [10, 20]}, {[ "a", 1 ]})'), [{ a: [20] }]);
});

test('operand errors', () => {
  assert.throws(() => rego({ query: 'x := json.filter([1], {"a"})', strict: true }),
    /json\.filter: operand 1 must be object but got array/);
  assert.throws(() => rego({ query: 'x := json.filter({"a": 1}, "a")', strict: true }),
    /json\.filter: invalid argument\(s\)/);
  assert.throws(() => rego({ query: 'x := json.filter({"a": 1}, {1})', strict: true }),
    /json\.filter: operand 2 must be array of \(any of\) \{string, array\} but got array containing number/);
});
