// L071-urlquery: urlquery.encode, .decode, .encode_object, .decode_object (DESIGN.md "Leaves"). Expected
// outcomes are OPA v1.23.0's, i.e. Go's net/url: QueryEscape, QueryUnescape, Values.Encode, ParseQuery.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const value = (query, opts = {}) => {
  const rows = JSON.parse(rego({ query, ...opts }));
  assert.equal(rows.length, 1, query);
  return rows[0].bindings.x;
};
const strictError = (query, opts = {}) => {
  try {
    rego({ query, strict: true, ...opts });
  } catch (err) {
    return [err.code, err.message];
  }
  assert.fail(`expected an error: ${query}`);
};

test('encode: QueryEscape keeps unreserved, space is +, the rest is %XX of the UTF-8 bytes', () => {
  assert.equal(value('x := urlquery.encode("a=b+1")'), 'a%3Db%2B1');
  assert.equal(value('x := urlquery.encode("")'), '');
  assert.equal(value('x := urlquery.encode("AZaz09-_.~")'), 'AZaz09-_.~');
  assert.equal(value('x := urlquery.encode("a b*c/d?e#f&g;h")'), 'a+b%2Ac%2Fd%3Fe%23f%26g%3Bh');
  assert.equal(value('x := urlquery.encode("é😀")'), '%C3%A9%F0%9F%98%80');
  assert.equal(value('x := urlquery.encode("\\u0000\\n")'), '%00%0A');
});

test('decode: QueryUnescape, + is space, hex either case, bad escapes refused in Go words', () => {
  assert.equal(value('x := urlquery.decode("a%3Db%2B1")'), 'a=b+1');
  assert.equal(value('x := urlquery.decode("a+b%20c")'), 'a b c');
  assert.equal(value('x := urlquery.decode("%3d%3D")'), '==');
  assert.equal(value('x := urlquery.decode("%C3%A9")'), 'é');
  assert.equal(value('x := urlquery.decode("")'), '');
  assert.deepEqual(strictError('x := urlquery.decode("%zz")'),
    ['eval_builtin_error', 'urlquery.decode: invalid URL escape "%zz"']);
  assert.deepEqual(strictError('x := urlquery.decode("a%2")'),
    ['eval_builtin_error', 'urlquery.decode: invalid URL escape "%2"']);
  assert.deepEqual(strictError('x := urlquery.decode("a%")'),
    ['eval_builtin_error', 'urlquery.decode: invalid URL escape "%"']);
  // Non-strict, a bad escape is simply undefined.
  assert.equal(rego({ query: 'x := urlquery.decode("%zz")' }), '[]');
});

test('decode: bytes that are not valid UTF-8 become one U+FFFD per byte', () => {
  assert.equal(value('x := urlquery.decode("%FF%FE")'), '��');
  assert.equal(value('x := urlquery.decode("%C3%28")'), '�(');
  assert.equal(value('x := urlquery.decode("%ED%A0%80")'), '���'); // a surrogate, refused byte by byte
  assert.equal(value('x := urlquery.decode("%00")'), '\0');
});

test('encode_object: Values.Encode sorts keys, one pair per array/set element', () => {
  assert.equal(value('x := urlquery.encode_object({})'), '');
  assert.equal(value('x := urlquery.encode_object({"a": "b", "c": "d"})'), 'a=b&c=d');
  assert.equal(value('x := urlquery.encode_object({"c": "d", "a": "b"})'), 'a=b&c=d');
  assert.equal(value('x := urlquery.encode_object({"a": "c=b+1"})'), 'a=c%3Db%2B1');
  assert.equal(value('x := urlquery.encode_object({"a": ["b+1", "c+2"]})'), 'a=b%2B1&a=c%2B2');
  assert.equal(value('x := urlquery.encode_object({"a": {"c", "b"}})'), 'a=b&a=c'); // set order
  assert.equal(value('x := urlquery.encode_object({"a": [], "b": set(), "c": ""})'), 'c=');
  assert.equal(value('x := urlquery.encode_object({"a b": "c d"})'), 'a+b=c+d');
});

test('encode_object: operand and element refusals in OPA words', () => {
  assert.deepEqual(strictError('x := urlquery.encode_object(input)', { input: '1' }),
    ['eval_type_error', 'urlquery.encode_object: operand 1 must be object but got number']);
  assert.deepEqual(strictError('x := urlquery.encode_object({1: "a"})'),
    ['eval_type_error', 'urlquery.encode_object: operand 1 must be object of strings but got object containing number']);
  assert.deepEqual(strictError('x := urlquery.encode_object(input)', { input: '{"a": 1}' }),
    ['eval_type_error',
      'urlquery.encode_object: operand 1 must be object of (any of) {string, array, set} but got object containing number']);
  assert.deepEqual(strictError('x := urlquery.encode_object(input)', { input: '{"a": ["b", 2]}' }),
    ['eval_type_error', 'urlquery.encode_object: operand 1 must be array of strings but got array containing number']);
  assert.deepEqual(strictError('x := urlquery.encode_object({"a": {"b", 2}})'),
    ['eval_type_error', 'urlquery.encode_object: operand 1 must be set of strings but got set containing number']);
});

test('decode_object: ParseQuery groups values in encounter order', () => {
  assert.deepEqual(value('x := urlquery.decode_object("a=value_a1&b=value_b&a=value_a2")'),
    { a: ['value_a1', 'value_a2'], b: ['value_b'] });
  assert.deepEqual(value('x := urlquery.decode_object("a=value_a1&b")'), { a: ['value_a1'], b: [''] });
  assert.deepEqual(value('x := urlquery.decode_object("")'), {});
  assert.deepEqual(value('x := urlquery.decode_object("&a=1&&b=2&")'), { a: ['1'], b: ['2'] });
  assert.deepEqual(value('x := urlquery.decode_object("a=b=c")'), { a: ['b=c'] });
  assert.deepEqual(value('x := urlquery.decode_object("a+b=c+d")'), { 'a b': ['c d'] });
  assert.deepEqual(value('x := urlquery.decode_object("=v")'), { '': ['v'] });
});

test('decode_object: semicolons and bad escapes are builtin errors, first error stands', () => {
  assert.deepEqual(strictError('x := urlquery.decode_object("a=1;b=2")'),
    ['eval_builtin_error', 'urlquery.decode_object: invalid semicolon separator in query']);
  assert.deepEqual(strictError('x := urlquery.decode_object("a=%zz")'),
    ['eval_builtin_error', 'urlquery.decode_object: invalid URL escape "%zz"']);
  assert.deepEqual(strictError('x := urlquery.decode_object("%zz=1")'),
    ['eval_builtin_error', 'urlquery.decode_object: invalid URL escape "%zz"']);
  // The semicolon refusal is per pair and precedes unescaping that pair; earlier pairs' errors stand.
  assert.deepEqual(strictError('x := urlquery.decode_object("a=%zz;b=2")'),
    ['eval_builtin_error', 'urlquery.decode_object: invalid semicolon separator in query']);
  assert.deepEqual(strictError('x := urlquery.decode_object("a=%zz&b=1;c=2")'),
    ['eval_builtin_error', 'urlquery.decode_object: invalid URL escape "%zz"']);
  assert.equal(rego({ query: 'x := urlquery.decode_object("a=1;b=2")' }), '[]');
});

test('operand type refusals for the string builtins', () => {
  for (const name of ['encode', 'decode', 'decode_object']) {
    assert.deepEqual(strictError(`x := urlquery.${name}(input)`, { input: 'true' }),
      ['eval_type_error', `urlquery.${name}: operand 1 must be string but got boolean`]);
  }
});

test('round trip: decode_object of encode_object', () => {
  assert.deepEqual(
    value('x := urlquery.decode_object(urlquery.encode_object({"a": ["1", "2"], "b c": "d+e"}))'),
    { a: ['1', '2'], 'b c': ['d+e'] });
});
