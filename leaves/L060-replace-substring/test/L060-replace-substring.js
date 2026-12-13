// L060-replace-substring: replace, strings.replace_n, substring (DESIGN.md "Leaves").
// Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, opts = {}) => rego({ query, ...opts });
const value = (query, opts) => JSON.parse(run(`x = ${query}`, opts))[0]?.bindings.x;

function strictError(query, code, message) {
  // Through data, so the operand reaches the builtin at run time (a literal would be a compile error).
  assert.throws(() => run(`x = ${query}`, { strict: true, data: '{"v": 1, "s": "foo", "b": true}' }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('replace: all non-overlapping matches', () => {
  assert.equal(value('replace("foo.bar.baz", ".", ",")'), 'foo,bar,baz');
  assert.equal(value('replace("foo...bar", "..", ",,")'), 'foo,,.bar');
  assert.equal(value('replace("aaa", "aa", "b")'), 'ba');
  assert.equal(value('replace("", "hi", "bye")'), '');
  assert.equal(value('replace("abc", "x", "y")'), 'abc');
  assert.equal(value('replace("aébé", "é", "e")'), 'aebe');
});

test('replace: empty old matches at every rune boundary', () => {
  assert.equal(value('replace("ab", "", "-")'), '-a-b-');
  assert.equal(value('replace("", "", "-")'), '-');
  assert.equal(value('replace("åä", "", "-")'), '-å-ä-');
  assert.equal(value('replace("😀x", "", "-")'), '-😀-x-');
});

test('replace: operand types', () => {
  strictError('replace(data.v, "a", "b")', 'eval_type_error', 'replace: operand 1 must be string but got number');
  strictError('replace("a", data.v, "b")', 'eval_type_error', 'replace: operand 2 must be string but got number');
  strictError('replace("a", "b", data.b)', 'eval_type_error', 'replace: operand 3 must be string but got boolean');
  assert.equal(run('x = replace(data.v, "a", "b")', { data: '{"v": 1}' }), '[]');
});

test('strings.replace_n: key order wins, output not re-scanned', () => {
  assert.equal(value('strings.replace_n({"<": "&lt;", ">": "&gt;"}, "This is <b>HTML</b>!")'),
    'This is &lt;b&gt;HTML&lt;/b&gt;!');
  assert.equal(value('strings.replace_n({"f": "x", "foo": "xxx"}, "foobar")'), 'xoobar');
  assert.equal(value('strings.replace_n({"info": "X", "anotherinfo": "Y"}, "anotherinfo")'), 'Y');
  assert.equal(value('strings.replace_n({"a": "YY", "bba": "bX"}, "bbab")'), 'bXb');
  assert.equal(value('strings.replace_n({"ab": "b", "b": "Y"}, "baaabbbba")'), 'YaabYYYa');
  assert.equal(value('strings.replace_n({"a": "b", "b": "a"}, "abba")'), 'baab');
  assert.equal(value('strings.replace_n({"a": "Xa", "ab": "X", "ba": "bYa", "aaa": "X"}, "aaaaab")'),
    'XaXaXaXaXab');
  assert.equal(value('strings.replace_n({"aab": "Y", "a": "", "b": ""}, "bbaab")'), '');
  assert.equal(value('strings.replace_n({}, "abc")'), 'abc');
  assert.equal(value('strings.replace_n({"x": "y"}, "abc")'), 'abc');
});

test('strings.replace_n: empty pattern inserts at every boundary', () => {
  assert.equal(value('strings.replace_n({"": "X"}, "")'), 'X');
  assert.equal(value('strings.replace_n({"": "X"}, "ab")'), 'XaXbX');
  assert.equal(value('strings.replace_n({"": "X", "a": "Y"}, "ab")'), 'XYXbX');
  assert.equal(value('strings.replace_n({"": "-", "é": "e"}, "aéb")'), '-a-e-b-');
  assert.equal(value('strings.replace_n({"": "X", "ab": "Y"}, "ab")'), 'XYX');
});

test('strings.replace_n: operand errors', () => {
  strictError('strings.replace_n({2: "x"}, "foo")', 'eval_type_error',
    'strings.replace_n: operand 1 non-string key found in pattern object');
  strictError('strings.replace_n({"foo": data.v}, "foo")', 'eval_type_error',
    'strings.replace_n: operand 1 non-string value found in pattern object');
  strictError('strings.replace_n({"foo": "baz"}, data.v)', 'eval_type_error',
    'strings.replace_n: operand 2 must be string but got number');
  strictError('strings.replace_n(data.s, "foo")', 'eval_type_error',
    'strings.replace_n: operand 1 must be object but got string');
});

test('substring: runes, remainder, clamping', () => {
  assert.equal(value('substring("abcdefgh", 2, 3)'), 'cde');
  assert.equal(value('substring("åäö", 0, 2)'), 'åä');
  assert.equal(value('substring("abcdefgh", 2, -1)'), 'cdefgh');
  assert.equal(value('substring("aåäö", 2, -1)'), 'äö');
  assert.equal(value('substring("abcdefgh", 2, 10000)'), 'cdefgh');
  assert.equal(value('substring("aaa", 3, -1)'), '');
  assert.equal(value('substring("aaa", 4, -1)'), '');
  assert.equal(value('substring("😀😀😀", 1, 1)'), '😀');
  assert.equal(value('substring("abc", 0, 0)'), '');
  assert.equal(value('substring("abc", 1.0, 1e0)'), 'b');
});

test('substring: errors', () => {
  strictError('substring("aaa", -1, -1)', 'eval_builtin_error', 'substring: negative offset');
  strictError('substring("åäö", -1, 2)', 'eval_builtin_error', 'substring: negative offset');
  assert.equal(run('x = substring("abc", 0, 1.5)'), '[]');
  assert.equal(run('x = substring("abc", 0.5, 1)'), '[]');
  strictError('substring(data.v, 0, 1)', 'eval_type_error', 'substring: operand 1 must be string but got number');
  strictError('substring("abc", data.s, 1)', 'eval_type_error', 'substring: operand 2 must be number but got string');
  strictError('substring("abc", 0, 1.5)', 'eval_type_error',
    'substring: operand 3 must be integer number but got floating-point number');
});
