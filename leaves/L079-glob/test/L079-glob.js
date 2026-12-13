// L079-glob: glob.match with delimiters (gobwas/glob semantics) and glob.quote_meta. Expected outcomes are
// OPA v1.23.0's, whose glob.match compiles the pattern with gobwas/glob.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const value = (query) => JSON.parse(rego({ query }))[0].bindings.x;
const match = (pattern, delimiters, string) =>
  value(`x := glob.match(${JSON.stringify(pattern)}, ${delimiters}, ${JSON.stringify(string)})`);

test('delimiters bound the single wildcard, the super wildcard crosses them', () => {
  assert.equal(match('*.github.com', '["."]', 'api.github.com'), true);
  assert.equal(match('*.github.com', '["."]', 'api.not-github.com'), false);
  assert.equal(match('api.**.com', '["."]', 'api.cdn.github.com'), true);
  assert.equal(match('*', '["."]', 'foo.bar'), false);
  assert.equal(match('*', '[]', 'foo.bar'), false);
  assert.equal(match('*', 'null', 'foo.bar'), true);
  assert.equal(match('*?*', '[".", "/"]', 'a/b'), false);
  assert.equal(match('*?*', '[".", "/"]', 'abc'), true);
  assert.equal(match('***', '["."]', ''), true);
});

test('wildcards need their characters and do not consume pattern literals', () => {
  assert.equal(match('?', 'null', ''), false);
  assert.equal(match('?at', '["f"]', 'fat'), false);
  assert.equal(match('?at', '["f"]', 'bat'), true);
  assert.equal(match('a/*/b', 'null', 'a/b'), false);
  assert.equal(match('a/*/b', 'null', 'a/x/b'), true);
  assert.equal(match('a/**/b', 'null', 'a/b'), false);
  assert.equal(match('a/**/b', 'null', 'a//b'), true);
  assert.equal(match('**/x', 'null', 'x'), false);
});

test('character classes, ranges and negation', () => {
  assert.equal(match('[abc]at', '[]', 'cat'), true);
  assert.equal(match('[!abc]at', '[]', 'fat'), true);
  assert.equal(match('[a-c]at', '[]', 'bat'), true);
  assert.equal(match('[!a-c]at', '[]', 'bat'), false);
  assert.equal(match('[!0-9]', 'null', ''), false);
  assert.equal(match('[a-]x', 'null', '-x'), true);
  assert.equal(match('[]x', 'null', 'x'), false);
  assert.equal(match('[!]x', 'null', 'ax'), true);
});

test('alternatives, nesting and the empty alternative', () => {
  assert.equal(match('{cat,bat,[fr]at}', '[]', 'rat'), true);
  assert.equal(match('{cat,bat,[fr]at}', '[]', 'at'), false);
  assert.equal(match('{**/,}x', 'null', 'x'), true);
  assert.equal(match('{a,{b,c}}d', 'null', 'cd'), true);
  assert.equal(match('x{a,b}y', 'null', 'xby'), true);
});

test('escapes make meta characters literal', () => {
  assert.equal(match('\\*', 'null', '*'), true);
  assert.equal(match('\\*', 'null', 'a'), false);
  assert.equal(match('a\\{b\\}', 'null', 'a{b}'), true);
  assert.equal(match('[\\]]', 'null', ']'), true);
});

test('glob.quote_meta escapes the meta characters only', () => {
  assert.equal(value('x := glob.quote_meta("*.github.com")'), '\\*.github.com');
  assert.equal(value('x := glob.quote_meta("a?b[c]{d},e\\\\f")'), 'a\\?b\\[c\\]\\{d\\}\\,e\\\\f');
  assert.equal(value('x := glob.quote_meta("plain-text_1")'), 'plain-text_1');
});

test('operand type errors carry OPA wording', () => {
  const strictError = (query) => {
    try {
      rego({ query, strict: true, input: '{"n":1,"s":".","a":[1]}' });
    } catch (err) {
      return [err.code, err.message];
    }
    return null;
  };
  assert.deepEqual(strictError('x := glob.match(input.n, null, "a")'), [
    'eval_type_error',
    'glob.match: operand 1 must be string but got number',
  ]);
  assert.deepEqual(strictError('x := glob.match("*", input.s, "a")'), [
    'eval_type_error',
    'glob.match: operand 2 must be one of {null, array} but got string',
  ]);
  assert.deepEqual(strictError('x := glob.match("*", input.a, "a")'), [
    'eval_type_error',
    'glob.match: operand 2 must be array of strings but got array containing number',
  ]);
  assert.deepEqual(strictError('x := glob.quote_meta(input.n)'), [
    'eval_type_error',
    'glob.quote_meta: operand 1 must be string but got number',
  ]);
});

test('a malformed pattern is a builtin error, undefined when not strict', () => {
  assert.throws(
    () => rego({ query: 'x := glob.match("[a", null, "a")', strict: true }),
    (err) => err.code === 'eval_builtin_error' && err.message === 'glob.match: unexpected end of input',
  );
  assert.equal(rego({ query: 'x := glob.match("[a", null, "a")' }), '[]');
});
