// L065-json-marshal: json.marshal as Go's encoding/json writes a Rego value.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { num } from '../src/core/number.js';
import { arrayOf, objectOf, setOf } from '../src/core/value.js';
import { marshal } from '../src/builtins/json-marshal.js';

const bound = (query) => JSON.parse(rego({ query }))[0].bindings.x;

test('scalars and empty composites', () => {
  assert.equal(bound('x := json.marshal(null)'), 'null');
  assert.equal(bound('x := json.marshal(true)'), 'true');
  assert.equal(bound('x := json.marshal("hi")'), '"hi"');
  assert.equal(bound('x := json.marshal([])'), '[]');
  assert.equal(bound('x := json.marshal({})'), '{}');
  assert.equal(bound('x := json.marshal(set())'), '[]');
});

test('sets are arrays in compare order, nested anywhere', () => {
  assert.equal(bound('x := json.marshal([{"foo": {3, 1, 2}}])'), '[{"foo":[1,2,3]}]');
  assert.equal(bound('x := json.marshal({{"b", "a"}, {2, 1}})'), '[[1,2],["a","b"]]');
});

test('numbers keep their text', () => {
  assert.equal(bound('x := json.marshal([1.0, 1e3, -0, 0.5])'), '[1.0,1e3,-0,0.5]');
  assert.equal(marshal(num('123456789012345678901234567890')), '123456789012345678901234567890');
});

test('Go string escaping: HTML, line separators, controls', () => {
  assert.equal(bound(String.raw`x := json.marshal("<a>&")`), String.raw`"\u003ca\u003e\u0026"`);
  assert.equal(bound(String.raw`x := json.marshal("\u2028\u2029")`), String.raw`"\u2028\u2029"`);
  assert.equal(bound(String.raw`x := json.marshal("\b\f\n\r\t\"\\")`), String.raw`"\u0008\u000c\n\r\t\"\\"`);
  assert.equal(bound(String.raw`x := json.marshal("\u0001\u001f")`), String.raw`"\u0001\u001f"`);
  // DEL and non-ASCII stand as themselves.
  assert.equal(bound('x := json.marshal("\\u007f\\u00e9\\u4e2d")'), '"\u007f\u00e9\u4e2d"');
});

test('objects in key compare order; non-string keys as their JSON text', () => {
  assert.equal(bound('x := json.marshal({"b": 1, "a": 2})'), '{"a":2,"b":1}');
  assert.equal(
    bound('x := json.marshal({1: "a", "1": "b", true: 1, null: null})'),
    '{"null":null,"true":1,"1":"a","1":"b"}',
  );
  assert.equal(bound('x := json.marshal({[1, 2]: {3, 1}})'), '{"[1,2]":[1,3]}');
  assert.equal(bound('x := json.marshal({{"k": "<"}: 1})'), String.raw`{"{\"k\":\"\\u003c\"}":1}`);
});

test('marshal() export over built values, deep nesting', () => {
  let v = arrayOf([]);
  for (let i = 0; i < 5000; i += 1) v = arrayOf([v]);
  assert.equal(marshal(v), '['.repeat(5001) + ']'.repeat(5001));
  assert.equal(marshal(objectOf([['a', setOf([num(2), num(1)])]])), '{"a":[1,2]}');
  assert.equal(marshal('a<b'), String.raw`"a\u003cb"`);
});

test('output argument binds and checks', () => {
  assert.equal(bound('json.marshal([1], x)'), '[1]');
  assert.deepEqual(JSON.parse(rego({ query: 'json.marshal([1], "[1]")' })).length, 1);
  assert.deepEqual(JSON.parse(rego({ query: 'json.marshal([1], "[2]")' })), []);
});
