// L086-hashes: crypto.md5, crypto.sha1, crypto.sha256 (DESIGN.md "Leaves"). The standard test vectors (RFC 1321,
// FIPS 180-4), the padding boundaries, UTF-8 operands, the operand refusal, and the exported digest().

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { digest } from '../src/builtins/hashes.js';

const value = (query, extra = {}) => {
  const rows = JSON.parse(rego({ modules: ['package test'], query, ...extra }));
  return rows[0].bindings.x;
};

test('the standard vectors, empty and "abc" and the quick brown fox', () => {
  assert.equal(value('x := crypto.md5("")'), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(value('x := crypto.md5("abc")'), '900150983cd24fb0d6963f7d28e17f72');
  assert.equal(
    value('x := crypto.md5("The quick brown fox jumps over the lazy dog")'),
    '9e107d9d372bb6826bd81d3542a419d6',
  );
  assert.equal(value('x := crypto.sha1("")'), 'da39a3ee5e6b4b0d3255bfef95601890afd80709');
  assert.equal(value('x := crypto.sha1("abc")'), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(
    value('x := crypto.sha1("The quick brown fox jumps over the lazy dog")'),
    '2fd4e1c67a2d28fced849ee1bb76e7391b93eb12',
  );
  assert.equal(
    value('x := crypto.sha256("")'),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    value('x := crypto.sha256("abc")'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    value('x := crypto.sha256("The quick brown fox jumps over the lazy dog")'),
    'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
  );
});

test('padding boundaries and a long input (one million "a")', () => {
  // 55 bytes pad in one block, 56 spill into a second; 64 is a whole block of message.
  assert.equal(value(`x := crypto.sha256("${'a'.repeat(55)}")`),
    '9f4390f8d30c2dd92ec9f095b65e2b9ae9b0a925a5258e241c9f1e910f734318');
  assert.equal(value(`x := crypto.sha256("${'a'.repeat(56)}")`),
    'b35439a4ac6f0948b6d6f9e3c6af0f5f590ce20f1bde7090ef7970686ec6738a');
  assert.equal(value(`x := crypto.md5("${'a'.repeat(64)}")`), '014842d480b571495a4a0363793f7367');
  assert.equal(value(`x := crypto.sha1("${'a'.repeat(1000000)}")`),
    '34aa973cd4c4daa4f61eeb2bdbad27316534016f');
  assert.equal(value(`x := crypto.sha256("${'a'.repeat(1000000)}")`),
    'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('a string is hashed as its UTF-8 bytes', () => {
  // "héllo" with U+00E9 (2 bytes), an astral character (4 bytes), a NUL byte inside.
  assert.equal(value('x := crypto.md5("héllo")'), 'be50e8478cf24ff3595bc7307fb91b50');
  assert.equal(value('x := crypto.sha256("\u{1f600}")'),
    'f0443a342c5ef54783a111b51ba56c938e474c32324d90c3a60c9c8e3a37e2d9');
  assert.equal(value('x := crypto.md5("a\\u0000b")'), '70350f6027bce3713f6b76473084309b');
});

test('a non-string operand is refused in OPA\'s words; non-strict leaves it undefined', () => {
  // A literal wrong-type operand is refused at compile time by the catalogue check; a value arriving through
  // input reaches the builtin, whose refusal is OPA's eval_type_error under strict, undefined without.
  assert.throws(() => value('x := crypto.md5(1)'), (err) => /invalid argument/.test(err.message));
  assert.throws(
    () => value('x := crypto.md5(input)', { input: '1', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'crypto.md5: operand 1 must be string but got number',
  );
  assert.equal(rego({ modules: ['package test'], query: 'x := crypto.sha1(input)', input: '[1]' }), '[]');
});

test('digest() answers the raw bytes for L087-hmac', () => {
  const bytes = digest('sha256', new TextEncoder().encode('abc'));
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 32);
  assert.equal(digest('md5', new Uint8Array(0)).length, 16);
  assert.equal(digest('sha1', new Uint8Array(0)).length, 20);
  assert.throws(() => digest('sha512', new Uint8Array(0)), /unknown algorithm/);
});
