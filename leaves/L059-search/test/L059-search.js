// L059-search: contains, indexof, indexof_n, strings.count (code point indices). Expected outcomes are
// OPA v1.23.0's (Go strings.Contains/Index/Count; empty needle refused by indexof/indexof_n only).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const bindings = (query, opts = {}) => JSON.parse(rego({ query, ...opts })).map((row) => row.bindings ?? {});
const x = (query, opts) => bindings(`x := ${query}`, opts).map((b) => b.x);

function strictError(query, code, message, opts = {}) {
  assert.throws(() => rego({ query, strict: true, ...opts }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('contains', () => {
  assert.deepEqual(x('contains("fireplace", "repl")'), [true]);
  assert.deepEqual(x('contains("abcdefgh", "ac")'), [false]);
  assert.deepEqual(x('contains("abc", "")'), [true]);
  assert.deepEqual(x('contains("", "")'), [true]);
  assert.deepEqual(x('contains("", "a")'), [false]);
  assert.deepEqual(x('contains("😇😀", "😀")'), [true]);
  assert.deepEqual(bindings('contains("abc", "b", y)'), [{ y: true }]);
});

test('indexof: code point index, -1 when absent', () => {
  assert.deepEqual(x('indexof("abcdefgh", "cde")'), [2]);
  assert.deepEqual(x('indexof("abcdefgh", "xyz")'), [-1]);
  assert.deepEqual(x('indexof("", "a")'), [-1]);
  assert.deepEqual(x('indexof("μx", "x")'), [1]);
  assert.deepEqual(x('indexof("🍧🍨🧁🍰🍮", "🍮")'), [4]);
  assert.deepEqual(x('indexof("aaaa", "aa")'), [0]);
});

test('indexof_n: every non-overlapping match', () => {
  assert.deepEqual(x('indexof_n("dogcatdogcat", "cat")'), [[3, 9]]);
  assert.deepEqual(x('indexof_n("dogcat", "rabbit")'), [[]]);
  assert.deepEqual(x('indexof_n("😇😀😇😀😇😀", "😀")'), [[1, 3, 5]]);
  assert.deepEqual(x('indexof_n("aaaa", "aa")'), [[0, 2]]);
  assert.deepEqual(x('indexof_n("aaa", "aa")'), [[0]]);
});

test('strings.count: non-overlapping, empty needle is code points + 1', () => {
  assert.deepEqual(x('strings.count("cheese", "e")'), [3]);
  assert.deepEqual(x('strings.count("11111", "11")'), [2]);
  assert.deepEqual(x('strings.count("dummy", "")'), [6]);
  assert.deepEqual(x('strings.count("", "")'), [1]);
  assert.deepEqual(x('strings.count("😇😀", "")'), [3]);
  assert.deepEqual(x('strings.count("", "x")'), [0]);
});

test('empty needle: indexof/indexof_n error, undefined when not strict', () => {
  assert.deepEqual(bindings('x := indexof("abc", "")'), []);
  assert.deepEqual(bindings('x := indexof_n("", "")'), []);
  strictError('x := indexof("abc", "")', 'eval_builtin_error', 'indexof: empty search character');
  strictError('x := indexof_n("", "")', 'eval_builtin_error', 'indexof_n: empty search character');
});

test('operand types in OPA words (via input, past the catalogue check)', () => {
  assert.deepEqual(bindings('x := contains(input, "a")', { input: '1' }), []);
  strictError('x := contains(input, "a")', 'eval_type_error',
    'contains: operand 1 must be string but got number', { input: '1' });
  strictError('x := indexof("abc", input)', 'eval_type_error',
    'indexof: operand 2 must be string but got boolean', { input: 'true' });
  strictError('x := strings.count("abc", input)', 'eval_type_error',
    'strings.count: operand 2 must be string but got array', { input: '[]' });
});
