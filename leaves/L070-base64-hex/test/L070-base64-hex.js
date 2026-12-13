// L070-base64-hex: base64/hex builtins over UTF-8 bytes (DESIGN.md "Leaves"). Expected outcomes are OPA
// v1.23.0's, over Go's encoding/base64 and encoding/hex.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { base64UrlDecode } from '../src/builtins/base64-hex.js';

const input = '{"n":1}';
const value = (query) => JSON.parse(rego({ query, input, strict: true }))[0].bindings.x;
const fails = (query, code, message) => assert.throws(
  () => rego({ query, input, strict: true }),
  (err) => {
    assert.deepEqual([err.code, err.message], [code, message]);
    return true;
  },
);

test('encode and decode, standard and url alphabets', () => {
  assert.equal(value('x := base64.encode("hello")'), 'aGVsbG8=');
  assert.equal(value('x := base64.encode("subjects?_d")'), 'c3ViamVjdHM/X2Q=');
  assert.equal(value('x := base64url.encode("subjects?_d")'), 'c3ViamVjdHM_X2Q=');
  assert.equal(value('x := base64url.encode_no_pad("hello")'), 'aGVsbG8');
  assert.equal(value('x := base64.encode("")'), '');
  assert.equal(value('x := base64.decode("")'), '');
  assert.equal(value('x := base64.decode("aGVsbG8=")'), 'hello');
  assert.equal(value('x := base64url.decode("aGVsbG8=")'), 'hello');
  assert.equal(value('x := base64url.decode("aGVsbG8")'), 'hello');
  assert.equal(value('x := base64url.decode("c3ViamVjdHM_X2Q")'), 'subjects?_d');
  // UTF-8 bytes, astral characters included.
  assert.equal(value('x := base64.encode("é𝄞")'), 'w6nwnYSe');
  assert.equal(value('x := base64.decode("w6nwnYSe")'), 'é𝄞');
  assert.equal(value('x := hex.encode("é")'), 'c3a9');
  assert.equal(value('x := hex.decode("C3A9")'), 'é');
});

test('is_valid is the padded standard decoding', () => {
  assert.equal(value('x := base64.is_valid("aGVsbG8=")'), true);
  assert.equal(value('x := base64.is_valid("")'), true);
  assert.equal(value('x := base64.is_valid("abc")'), false);
  assert.equal(value('x := base64.is_valid("aGVsbG8")'), false);
  assert.equal(value('x := base64.is_valid("{\'not\':\'base64\'}")'), false);
  assert.equal(value('x := base64.is_valid("aGVs\\nbG8=")'), true);
});

test('Go decoder refusals carry Go indexes', () => {
  const bad = (s, n) => fails(`x := base64.decode(${JSON.stringify(s)})`,
    'eval_builtin_error', `base64.decode: illegal base64 data at input byte ${n}`);
  bad('YQ', 0); // missing padding: the quantum's start
  bad('AAAAAA', 4);
  bad('YQ=', 3); // not enough padding: the input's length
  bad('!AAA', 0);
  bad('A!AA', 1);
  bad('AA=A', 2); // incorrect padding
  bad('A===', 1);
  bad('YQ==\n', 5); // nothing after the padding, not even a newline
  bad('YQ==YQ==', 2); // padding is only padding near the end
  assert.equal(value('x := base64.decode("YQ\\n==")'), 'a');
  assert.equal(value('x := base64.decode("YWI=")'), 'ab');
  // The url decoder reports the raw attempt when both forms refuse.
  fails('x := base64url.decode("aGVsbG8===")', 'eval_builtin_error',
    'base64url.decode: illegal base64 data at input byte 7');
  fails('x := base64url.decode("aGVs+bG8=")', 'eval_builtin_error',
    'base64url.decode: illegal base64 data at input byte 4');
  // A final raw quantum of one digit yields nothing, as Go's decoder does.
  assert.equal(value('x := base64url.decode("Y")'), '');
});

test('hex refusals in Go words', () => {
  assert.equal(value('x := hex.encode("lorem ipsum")'), '6c6f72656d20697073756d');
  assert.equal(value('x := hex.decode("6C6F")'), 'lo');
  fails('x := hex.decode("fghijkl")', 'eval_builtin_error',
    "hex.decode: encoding/hex: invalid byte: U+0067 'g'");
  fails('x := hex.decode("abc")', 'eval_builtin_error', 'hex.decode: encoding/hex: odd length hex string');
  fails('x := hex.decode("abg")', 'eval_builtin_error',
    "hex.decode: encoding/hex: invalid byte: U+0067 'g'");
  fails('x := hex.decode("0\\n")', 'eval_builtin_error', 'hex.decode: encoding/hex: invalid byte: U+000A');
  fails('x := hex.decode("éé")', 'eval_builtin_error',
    "hex.decode: encoding/hex: invalid byte: U+00C3 'Ã'");
});

test('invalid UTF-8 decodes byte by byte to U+FFFD', () => {
  assert.equal(value('x := count(hex.decode("e284"))'), 2);
  assert.equal(value('x := hex.decode("eda080")'), '\ufffd\ufffd\ufffd');
  assert.equal(value('x := hex.decode("61ff62")'), 'a\ufffdb');
  assert.equal(value('x := count(base64.decode("2E84ZuPUd7zfvCZSNEchVpDEIj6PL7JfLpIqyxVG16k="))'), 30);
});

test('operand type errors, and undefined when not strict', () => {
  fails('x := base64.encode(input.n)', 'eval_type_error',
    'base64.encode: operand 1 must be string but got number');
  fails('x := base64.is_valid(input.n)', 'eval_type_error',
    'base64.is_valid: operand 1 must be string but got number');
  assert.equal(rego({ query: 'x := base64.decode("!")' }), '[]');
});

test('base64UrlDecode export', () => {
  assert.deepEqual([...base64UrlDecode('aGVsbG8=')], [...Buffer.from('hello')]);
  assert.deepEqual([...base64UrlDecode('aGVsbG8')], [...Buffer.from('hello')]);
  assert.deepEqual([...base64UrlDecode('-_8')], [0xfb, 0xff]);
  assert.equal(base64UrlDecode('aGVsbG8!'), null);
  assert.equal(base64UrlDecode(1), null);
});
