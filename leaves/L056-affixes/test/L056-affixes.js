// L056-affixes: startswith, endswith, strings.any_prefix_match, strings.any_suffix_match.
// Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, input = '{}', strict = false) =>
  JSON.parse(rego({ query, input, strict })).map((row) => row.bindings ?? {});
const val = (query, input, strict) => run(`x := ${query}`, input, strict).map((b) => b.x);

test('startswith / endswith', () => {
  assert.deepEqual(val('startswith("abcdefgh", "abc")'), [true]);
  assert.deepEqual(val('startswith("abcdefgh", "bcd")'), [false]);
  assert.deepEqual(val('endswith("abcdefgh", "fgh")'), [true]);
  assert.deepEqual(val('endswith("abcdefgh", "fg")'), [false]);
  assert.deepEqual(val('startswith("abc", "")'), [true]);
  assert.deepEqual(val('endswith("", "")'), [true]);
  assert.deepEqual(val('startswith("", "a")'), [false]);
  assert.deepEqual(val('startswith("héllo", "hé")'), [true]);
  assert.deepEqual(val('endswith("a😀b", "😀b")'), [true]);
  assert.deepEqual(val('startswith("abc", "abcd")'), [false]);
});

test('any_prefix_match / any_suffix_match operand shapes', () => {
  assert.deepEqual(val('strings.any_prefix_match("foobar", "foo")'), [true]);
  assert.deepEqual(val('strings.any_prefix_match(["foobar", "baz"], ["qux", "ba"])'), [true]);
  assert.deepEqual(val('strings.any_prefix_match({"foobar"}, {"foo"})'), [true]);
  assert.deepEqual(val('strings.any_prefix_match(["foobar"], "qux")'), [false]);
  assert.deepEqual(val('strings.any_prefix_match([], ["foo"])'), [false]);
  assert.deepEqual(val('strings.any_prefix_match(["foobar"], [])'), [false]);
  assert.deepEqual(val('strings.any_prefix_match([""], [""])'), [true]);
  assert.deepEqual(val('strings.any_prefix_match([""], ["a"])'), [false]);
  assert.deepEqual(val('strings.any_prefix_match(["a"], [""])'), [true]);
  assert.deepEqual(val('strings.any_suffix_match(["foobar"], ["bar", "qux"])'), [true]);
  assert.deepEqual(val('strings.any_suffix_match("foobar", {"qux"})'), [false]);
  assert.deepEqual(val('strings.any_suffix_match({"foobar", "baz"}, "az")'), [true]);
});

test('operand type errors, strict and not', () => {
  const input = '{"n":1,"a":["foo",2],"s":"foo"}';
  // Non-strict: undefined, so the assignment yields no result.
  assert.deepEqual(val('startswith(input.n, "a")', input), []);
  assert.deepEqual(val('strings.any_prefix_match(input.a, "foo")', input), []);
  // A bad element refuses even though an earlier pair matches.
  assert.deepEqual(val('strings.any_prefix_match(input.s, input.a)', input), []);
  assert.throws(
    () => rego({ query: 'x := strings.any_prefix_match(input.a, "foo")', input, strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('strings.any_prefix_match: operand 1 must be array of strings but got array containing number'),
  );
  assert.throws(
    () => rego({ query: 'x := strings.any_suffix_match("foo", input.n)', input, strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('strings.any_suffix_match: operand 2 must be one of {string, set, array} but got number'),
  );
  assert.throws(
    () => rego({ query: 'x := endswith(input.s, input.n)', input, strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('endswith: operand 2 must be string but got number'),
  );
});
