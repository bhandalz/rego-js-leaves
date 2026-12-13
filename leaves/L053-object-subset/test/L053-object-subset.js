// L053-object-subset: object.subset(super, sub) (DESIGN.md "Leaves"). Objects recurse key by key; sets and
// arrays compare elements by value only; an array super also takes a set sub. Other pairings are OPA's
// eval_type_error.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: [], query, ...extra });
const bound = (query, value) =>
  `[{"bindings":{"x":${value}},"expressions":[{"text":${JSON.stringify(query)},"value":true}]}]`;
const subset = (superText, subText, extra) => {
  const query = `x := object.subset(${superText}, ${subText})`;
  return [query, run(query, extra)];
};

test('objects: every sub key present, values equal or recursively subset', () => {
  for (const [superText, subText, want] of [
    ['{"a": 5, "b": 7, "c": 15}', '{"a": 5}', 'true'],
    ['{"a": 5}', '{"a": 5, "b": 7}', 'false'],
    ['{"a": 5, "b": 7}', '{"a": 5, "b": 10}', 'false'],
    ['{"a": {"x": 10, "y": 15, "z": 20}}', '{"a": {"x": 10, "y": 15}}', 'true'],
    ['{"a": {"x": 10}}', '{"a": {"x": 10, "y": 15}}', 'false'],
    ['{"a": {"s": {1, 2, 3, 4}, "r": [6, 7, 8, 9]}}', '{"a": {"s": {4, 1}, "r": [6, 7]}}', 'true'],
    ['{"a": [1, 2, 3]}', '{"a": {2}}', 'false'], // nested array/set does not recurse
    ['{"a": {1, 2}}', '{"a": [1]}', 'false'],
    ['{"a": 1}', '{}', 'true'],
    ['{}', '{}', 'true'],
    ['{[1, 2]: {"b": 1, "c": 2}}', '{[1, 2]: {"b": 1}}', 'true'], // composite keys by value
    ['{"a": 1.0}', '{"a": 1}', 'true'],
  ]) {
    const [query, got] = subset(superText, subText);
    assert.equal(got, bound(query, want), query);
  }
});

test('sets: containment by value, nested sets only when equal', () => {
  for (const [superText, subText, want] of [
    ['{1, 2, 3}', '{3, 2}', 'true'],
    ['{3, 2}', '{1, 2, 3}', 'false'],
    ['{1, 2, {"a", "b", "c"}}', '{2, {"a", "b", "c"}}', 'true'],
    ['{1, 2, {"a", "b", "c"}}', '{2, {"a", "b"}}', 'false'],
    ['{1, 2}', 'set()', 'true'],
    ['set()', 'set()', 'true'],
  ]) {
    const [query, got] = subset(superText, subText);
    assert.equal(got, bound(query, want), query);
  }
});

test('arrays: sub appears as one contiguous run of equal elements', () => {
  for (const [superText, subText, want] of [
    ['[1, 2, 3, 4, 5, 6]', '[3, 4, 5]', 'true'],
    ['[1, 2, 3, 4, 5, 6]', '[1, 2, 3]', 'true'],
    ['[1, 2, 3, 4, 5, 6]', '[4, 5, 6]', 'true'],
    ['[1, 2, 3, 4, 5, 6]', '[2, 4]', 'false'], // present but not contiguous
    ['[1, 2, 3, 4, 5, 6]', '[4, 5, 6, 8]', 'false'],
    ['[1, 1, 2]', '[1, 2]', 'true'], // restart after a partial match
    ['[[1, 2], [3]]', '[[3]]', 'true'],
    ['[{"a": 1, "b": 2}]', '[{"a": 1}]', 'false'], // no recursion into elements
    ['[1, 2]', '[]', 'true'],
    ['[]', '[]', 'true'],
    ['[]', '[1]', 'false'],
  ]) {
    const [query, got] = subset(superText, subText);
    assert.equal(got, bound(query, want), query);
  }
});

test('array super, set sub: OPA counts matching super elements, duplicates included', () => {
  for (const [superText, subText, want] of [
    ['[1, 2, 3, 4, 5, 6]', '{4, 3, 2}', 'true'],
    ['[1, 2, 3, 4, 5, 6]', '{9, 8, 7}', 'false'],
    ['[1, 1]', '{1, 2}', 'true'], // the duplicate counts twice, as in OPA
    ['[1]', 'set()', 'true'],
    ['[]', 'set()', 'false'], // an empty super never reaches the count
  ]) {
    const [query, got] = subset(superText, subText);
    assert.equal(got, bound(query, want), query);
  }
});

test('other pairings are the eval_type_error, undefined when not strict', () => {
  const message = 'object.subset: both arguments object.subset must be of the same type or array and set';
  for (const query of [
    'x := object.subset({1, 2}, [1])', // set super, array sub
    'x := object.subset({"a": 1}, {1})',
    'x := object.subset([1], {"a": 1})',
    'x := object.subset({1}, {"a": 1})',
  ]) {
    assert.equal(run(query), '[]', query);
    assert.throws(
      () => run(query, { strict: true }),
      (err) => err.code === 'eval_type_error' && err.message === message,
      query,
    );
  }
  // A scalar reached through input is the same refusal; a literal scalar is the catalogue's compile error.
  assert.throws(
    () => run('x := object.subset(input, {"a": 1})', { input: '5', strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === message,
  );
  assert.equal(run('x := object.subset(input, {"a": 1})', { input: '5' }), '[]');
});

test('the output argument binds and checks', () => {
  assert.equal(
    run('object.subset({"a": 1}, {}, x)'),
    '[{"bindings":{"x":true},"expressions":[{"text":"object.subset({\\"a\\": 1}, {}, x)","value":true}]}]',
  );
  assert.equal(run('object.subset({"a": 1}, {"a": 2}, true)'), '[]');
  assert.equal(run('object.subset({"a": 1}, {"a": 2}, false)').includes('"value":true'), true);
});
