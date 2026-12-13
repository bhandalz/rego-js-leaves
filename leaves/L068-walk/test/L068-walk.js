// L068-walk: walk yields [path, value] for the root and every descendant, depth-first pre-order; array
// indices are numbers, object keys and set elements are themselves; objects/sets in compare() order.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query, extra = {}) => rego({ modules, query, ...extra });
const setOf = (body) => run([`package test\np contains x if { ${body} }`], 'data.test.p = x');

test('scalar, empty collections: just the root', () => {
  assert.equal(setOf('walk(5, x)'), '[{"bindings":{"x":[[[],5]]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
  assert.equal(setOf('walk([], x)'), '[{"bindings":{"x":[[[],[]]]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
  assert.equal(setOf('walk({}, x)'), '[{"bindings":{"x":[[[],{}]]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
  assert.equal(setOf('walk(null, x)'), '[{"bindings":{"x":[[[],null]]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
});

test('arrays and objects, pre-order, keys sorted', () => {
  assert.equal(
    setOf('walk([1, [2]], x)'),
    '[{"bindings":{"x":[[[],[1,[2]]],[[0],1],[[1],[2]],[[1,0],2]]},"expressions":[{"text":"data.test.p = x","value":true}]}]',
  );
  assert.equal(
    setOf('walk({"b": 1, "a": 2}, x)'),
    '[{"bindings":{"x":[[[],{"a":2,"b":1}],[["a"],2],[["b"],1]]},"expressions":[{"text":"data.test.p = x","value":true}]}]',
  );
});

test('sets: the element is its own path segment', () => {
  assert.equal(
    setOf('walk({{1, 2}}, x)'),
    '[{"bindings":{"x":[[[],[[1,2]]],[[[1,2]],[1,2]],[[[1,2],1],1],[[[1,2],2],2]]},"expressions":[{"text":"data.test.p = x","value":true}]}]',
  );
  assert.equal(
    setOf('walk({[1, 2]: {"a"}}, x)'),
    '[{"bindings":{"x":[[[],{"[1,2]":["a"]}],[[[1,2]],["a"]],[[[1,2],"a"],"a"]]},"expressions":[{"text":"data.test.p = x","value":true}]}]',
  );
});

test('output patterns: wildcard path, ground path, no match', () => {
  assert.equal(setOf('walk([1, 2], [_, x])'), '[{"bindings":{"x":[1,2,[1,2]]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
  assert.equal(setOf('walk([1, 2], [[1], x])'), '[{"bindings":{"x":[2]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
  assert.equal(setOf('walk([1, 2], [[5], x])'), '[{"bindings":{"x":[]},"expressions":[{"text":"data.test.p = x","value":true}]}]');
});

test('one-argument form under assign iterates', () => {
  const modules = ['package test\np contains [path, v] if { [path, v] := walk({"a": [10, 20]}); v == 20 }'];
  assert.equal(
    run(modules, 'data.test.p = x'),
    '[{"bindings":{"x":[[["a",1],20]]},"expressions":[{"text":"data.test.p = x","value":true}]}]',
  );
});
