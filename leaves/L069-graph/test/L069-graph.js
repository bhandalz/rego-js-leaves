// L069-graph: graph.reachable, graph.reachable_paths (DESIGN.md "Leaves"). Expected outcomes are
// OPA v1.23.0's: only graph keys are vertices, malformed adjacency counts as no neighbours, and
// reachable_paths gives every maximal simple path from an initial vertex.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, input = '{}', strict = false) => rego({ query, input, strict });
const value = (query, input, strict) => JSON.parse(run(query, input, strict))[0].bindings.x;

test('reachable: empty, cycle, components, arrays', () => {
  assert.deepEqual(value('x := graph.reachable({}, {"a"})'), []);
  assert.deepEqual(
    value('x := graph.reachable({"a": {"b"}, "b": {"c"}, "c": {"a"}}, {"a"})'),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(
    value('x := graph.reachable({"a": {"b", "c"}, "b": {"d"}, "c": {"d"}, "d": set(), "e": {"f"}, "f": {"e"}, "x": {"x"}}, {"b", "e"})'),
    ['b', 'd', 'e', 'f'],
  );
  assert.deepEqual(
    value('x := graph.reachable({"a": ["b"], "b": ["c"], "c": ["a"]}, ["a"])'),
    ['a', 'b', 'c'],
  );
});

test('reachable: only keys are vertices; malformed adjacency has no neighbours', () => {
  assert.deepEqual(value('x := graph.reachable({"a": {"b"}}, {"a"})'), ['a']);
  assert.deepEqual(value('x := graph.reachable({"a": {"b"}}, {"b"})'), []);
  assert.deepEqual(value('x := graph.reachable(input.g, input.i)', '{"g": {"a": null}, "i": ["a"]}'), ['a']);
  assert.deepEqual(value('x := graph.reachable(input.g, input.i)', '{"g": {"a": "b", "b": []}, "i": ["a"]}'), ['a']);
  assert.deepEqual(value('x := graph.reachable({"a": []}, [])'), []);
  assert.deepEqual(value('x := graph.reachable({"a": ["a", "a"]}, ["a", "a"])'), ['a']);
});

test('reachable: vertices of any type, matched by value', () => {
  assert.deepEqual(
    value('x := graph.reachable({[1, 2]: {{"k": 1}}, {"k": 1}: {null}, null: set()}, {[1, 2]})'),
    [null, [1, 2], { k: 1 }],
  );
  assert.deepEqual(value('x := graph.reachable({1: {2}, 2: set()}, {1.0})'), [1, 2]);
});

test('reachable_paths: empty, malformed adjacency, shared ancestor', () => {
  assert.deepEqual(value('x := graph.reachable_paths({}, {"a"})'), []);
  assert.deepEqual(value('x := graph.reachable_paths(input.g, input.i)', '{"g": {"a": null}, "i": ["a"]}'), [['a']]);
  assert.deepEqual(
    value('x := graph.reachable_paths(input.g, input.i)',
      '{"g": {"1": [], "2": ["1"], "3": ["2"], "4": ["3", "2"], "5": ["4"]}, "i": ["5"]}'),
    [['5', '4', '2', '1'], ['5', '4', '3', '2', '1']],
  );
});

test('reachable_paths: cycles end paths, branches all appear', () => {
  assert.deepEqual(
    value('x := graph.reachable_paths({"a": {"b"}, "b": {"c"}, "c": {"a"}}, {"a"})'),
    [['a', 'b', 'c']],
  );
  assert.deepEqual(value('x := graph.reachable_paths({"a": {"a"}}, {"a"})'), [['a']]);
  assert.deepEqual(
    value('x := graph.reachable_paths({"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": []}, ["a"])'),
    [['a', 'b', 'd'], ['a', 'c', 'd']],
  );
  // A neighbour that is not a vertex does not extend the path.
  assert.deepEqual(value('x := graph.reachable_paths({"a": ["b"]}, ["a"])'), [['a']]);
  // Two initial vertices: both routes, duplicates once.
  assert.deepEqual(
    value('x := graph.reachable_paths({"a": ["c"], "b": ["c"], "c": []}, ["a", "b", "a"])'),
    [['a', 'c'], ['b', 'c']],
  );
});

test('operand refusals, in OPA words, graph checked first', () => {
  const refused = (query, input, message) => assert.throws(
    () => run(query, input, true),
    (err) => err.code === 'eval_type_error' && err.message === message,
  );
  refused('x := graph.reachable(input.g, input.i)', '{"g": 1, "i": [1]}',
    'graph.reachable: operand 1 must be object but got number');
  refused('x := graph.reachable(input.g, input.i)', '{"g": {"a": []}, "i": "a"}',
    'graph.reachable: operand 2 must be one of {array, set} but got string');
  refused('x := graph.reachable_paths(input.g, input.i)', '{"g": 1, "i": [1]}',
    'graph.reachable_paths: operand 1 must be object but got number');
  refused('x := graph.reachable_paths(input.g, input.i)', '{"g": {"a": []}, "i": "a"}',
    'graph.reachable_paths: operand 2 must be one of {array, set} but got string');
  refused('x := graph.reachable(input.g, input.i)', '{"g": [], "i": "a"}',
    'graph.reachable: operand 1 must be object but got array');
  // Non-strict: the call is undefined, not an error.
  assert.deepEqual(JSON.parse(run('x := graph.reachable(input.g, input.i)', '{"g": 1, "i": [1]}')), []);
});
