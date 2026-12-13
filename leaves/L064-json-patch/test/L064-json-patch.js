// L064-json-patch: json.patch (RFC 6902, sets included) and json.pointer_escape. Outcomes are OPA v1.23.0's:
// a failed patch is undefined (a builtin error under strict).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bindings = (query, strict = false) =>
  JSON.parse(rego({ query, strict })).map((row) => row.bindings ?? {});

test('object and array ops', () => {
  assert.deepEqual(bindings('x := json.patch({"foo": "bar"}, [{"op": "add", "path": "/baz", "value": "qux"}])'),
    [{ x: { baz: 'qux', foo: 'bar' } }]);
  assert.deepEqual(bindings('x := json.patch({"foo": ["bar", "baz"]}, [{"op": "add", "path": "/foo/1", "value": "qux"}])'),
    [{ x: { foo: ['bar', 'qux', 'baz'] } }]);
  assert.deepEqual(bindings('x := json.patch([1, 2], [{"op": "add", "path": "/-", "value": 3}])'), [{ x: [1, 2, 3] }]);
  assert.deepEqual(bindings('x := json.patch({"a": {"b": 1}}, [{"op": "remove", "path": "/a/b"}])'), [{ x: { a: {} } }]);
  assert.deepEqual(bindings('x := json.patch({"a": 1}, [{"op": "replace", "path": "", "value": [1]}])'), [{ x: [1] }]);
  assert.deepEqual(bindings('x := json.patch({"a": 1, "b": 2}, [{"op": "move", "from": "/a", "path": "/c"}])'),
    [{ x: { b: 2, c: 1 } }]);
  assert.deepEqual(bindings('x := json.patch({"a": 1}, [{"op": "copy", "from": "/a", "path": "/b"}])'),
    [{ x: { a: 1, b: 1 } }]);
  assert.deepEqual(bindings('x := json.patch({"a/b": {"~x": 1}}, [{"op": "test", "path": "/a~1b/~0x", "value": 1}])'),
    [{ x: { 'a/b': { '~x': 1 } } }]);
});

test('sets and array paths', () => {
  assert.deepEqual(bindings('x := json.patch({"foo": {"a", "b"}}, [{"op": "remove", "path": "foo/b"}])'),
    [{ x: { foo: ['a'] } }]);
  assert.deepEqual(bindings('x := json.patch({"foo": {"a"}}, [{"op": "add", "path": "foo/d", "value": "d"}])'),
    [{ x: { foo: ['a', 'd'] } }]);
  assert.deepEqual(bindings('x := json.patch({[1]}, [{"op": "add", "path": [[1], 1], "value": 2}])'),
    [{ x: [[1, 2]] }]);
});

test('failures are undefined', () => {
  for (const q of [
    'x := json.patch({"q": 1}, [{"op": "add", "path": "/a/b", "value": 1}])',
    'x := json.patch([1], [{"op": "add", "path": "/2", "value": 1}])',
    'x := json.patch([1], [{"op": "remove", "path": "/01"}])',
    'x := json.patch({"a": 1}, [{"op": "test", "path": "/a", "value": 2}])',
    'x := json.patch({"a": {"b": 1}}, [{"op": "move", "from": "/a", "path": "/a/c"}])',
    'x := json.patch({}, [{"op": "bogus", "path": "/a"}])',
    'x := json.patch({}, [{"op": "add", "value": 1}])',
    'x := json.patch({"foo": {"a"}}, [{"op": "add", "path": "foo/d", "value": "e"}])',
  ]) assert.deepEqual(bindings(q), [], q);
  assert.throws(
    () => bindings('x := json.patch({"a": 1}, [{"op": "test", "path": "/a", "value": 2}])', true),
    (err) => err.code === 'eval_builtin_error',
  );
});

test('json.pointer_escape', () => {
  assert.deepEqual(bindings('x := json.pointer_escape("a/b~c")'), [{ x: 'a~1b~0c' }]);
  assert.deepEqual(bindings('x := json.pointer_escape("")'), [{ x: '' }]);
});
