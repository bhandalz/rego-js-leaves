// L057-trim: trim, trim_left, trim_right, trim_prefix, trim_suffix, trim_space (Go strings.Trim*,
// unicode.IsSpace for trim_space).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: [], query, ...extra });
const bound = (text, value) =>
  `[{"bindings":{"x":${JSON.stringify(value)}},"expressions":[{"text":${JSON.stringify(text)},"value":true}]}]`;
const q = (expr, value, extra) => assert.equal(run(`x := ${expr}`, extra), bound(`x := ${expr}`, value));

test('trim removes cutset runes from both ends, repeatedly; interior untouched', () => {
  q('trim("¡¡¡foo, bar!!!", "!¡")', 'foo, bar');
  q('trim("abca", "ac")', 'b');
  q('trim("aaa", "a")', '');
  q('trim("foo", "")', 'foo');
  q('trim("", "x")', '');
  q('trim("aXbXa", "a")', 'XbX');
});

test('trim_left / trim_right touch one end only', () => {
  q('trim_left("¡¡¡foo!!!", "!¡")', 'foo!!!');
  q('trim_right("¡¡¡foo!!!", "!¡")', '¡¡¡foo');
  q('trim_left("foo", "")', 'foo');
  q('trim_right("foo", "")', 'foo');
});

test('trim_prefix / trim_suffix remove the whole string once, or nothing', () => {
  q('trim_prefix("¡¡¡foo, bar!!!", "¡¡¡foo")', ', bar!!!');
  q('trim_prefix("foofoo", "foo")', 'foo');
  q('trim_prefix("foo", "bar")', 'foo');
  q('trim_prefix("foo", "")', 'foo');
  q('trim_suffix("¡¡¡foo, bar!!!", ", bar!!!")', '¡¡¡foo');
  q('trim_suffix("foofoo", "foo")', 'foo');
  q('trim_suffix("foo", "bar")', 'foo');
  q('trim_suffix("foo", "")', 'foo');
});

test('trim_space follows Go unicode.IsSpace, not JavaScript \\s', () => {
  q('trim_space(" \\t\\n\\u000b\\f\\r foo \\r\\n ")', 'foo');
  // U+0085 (NEL) and U+00A0 (NBSP) are space in Go; U+FEFF is not, though JS \s matches it.
  q('trim_space("\\u0085\\u00a0foo\\u00a0\\u0085")', 'foo');
  q('trim_space("\\ufefffoo\\ufeff")', '\ufefffoo\ufeff');
  // Zs spaces and the line/paragraph separators.
  q('trim_space("\\u1680\\u2003\\u2028foo\\u2029\\u202f\\u205f\\u3000")', 'foo');
  q('trim_space("")', '');
  q('trim_space("   ")', '');
  q('trim_space("a b")', 'a b');
});

test('cutset and string walk code points, astral runes trim whole', () => {
  q('trim("😀😀foo😀", "😀")', 'foo');
  q('trim_left("😀x", "😀")', 'x');
  q('trim_prefix("😀foo", "😀")', 'foo');
  q('trim_suffix("foo😀", "😀")', 'foo');
});

test('wrong operand types are refused in OPA words; non-strict leaves undefined', () => {
  const input = { input: '{"n":1,"s":" foo "}' };
  assert.throws(
    () => run('x := trim(input.n, " ")', { ...input, strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'trim: operand 1 must be string but got number',
  );
  assert.throws(
    () => run('x := trim_left(input.s, input.n)', { ...input, strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'trim_left: operand 2 must be string but got number',
  );
  assert.throws(
    () => run('x := trim_space(input.n)', { ...input, strict: true }),
    (err) => err.code === 'eval_type_error' && err.message === 'trim_space: operand 1 must be string but got number',
  );
  assert.equal(run('x := trim(input.n, " ")', input), '[]');
  // Output-argument form binds and checks.
  assert.equal(
    run('trim_space(" foo ", y)'),
    '[{"bindings":{"y":"foo"},"expressions":[{"text":"trim_space(\\" foo \\", y)","value":true}]}]',
  );
  assert.equal(run('trim_space(" foo ", "bar")'), '[]');
});
