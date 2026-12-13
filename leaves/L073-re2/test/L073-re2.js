// L073-re2: Go regexp syntax and leftmost-first matching, regex.match, regex.is_valid
// (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's (Go regexp semantics).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { compileRegex } from '../src/builtins/re2.js';

const match = (pattern, value) => compileRegex(pattern).exec(value) !== null;
const valid = (pattern) => {
  try {
    compileRegex(pattern);
    return true;
  } catch {
    return false;
  }
};

test('regex.match and regex.is_valid through rego()', () => {
  const run = (query) => JSON.parse(rego({ query }));
  assert.equal(run('x = regex.match("^[a-z]+\\\\[[0-9]+\\\\]$", "foo[1]")')[0].bindings.x, true);
  assert.equal(run('x = regex.match("^$", "something")')[0].bindings.x, false);
  assert.equal(run('x = regex.is_valid(".+")')[0].bindings.x, true);
  assert.equal(run('x = regex.is_valid("++")')[0].bindings.x, false);
  assert.equal(JSON.parse(rego({ query: 'x = regex.is_valid(data.num)', data: '{"num":10}' }))[0].bindings.x, false);
  // Bad pattern: undefined when not strict, eval_builtin_error when strict.
  assert.deepEqual(run('x = regex.match("$^[[[", "something")'), []);
  assert.throws(
    () => rego({ query: 'x = regex.match("++", "a")', strict: true }),
    (err) => err.code === 'eval_builtin_error'
      && err.message === 'regex.match: error parsing regexp: missing argument to repetition operator: `+`',
  );
  assert.throws(
    () => rego({ query: 'x = regex.match(data.num, "a")', data: '{"num":1}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message === 'regex.match: operand 1 must be string but got number',
  );
});

test('anchors are text anchors unless flag m', () => {
  assert.equal(match('^b', 'a\nb'), false);
  assert.equal(match('(?m)^b', 'a\nb'), true);
  assert.equal(match('a$', 'a\n'), false); // Go $ is end of text, not before final newline
  assert.equal(match('(?m)a$', 'a\nb'), true);
  assert.equal(match('\\Aa\\z', 'a'), true);
  assert.equal(match('a\\z', 'a\n'), false);
  assert.equal(match('.', '\r'), true); // Go . excludes only \n
  assert.equal(match('.', '\n'), false);
  assert.equal(match('(?s).', '\n'), true);
});

test('classes: POSIX, Perl, negation, ranges', () => {
  assert.equal(match('^[[:alpha:]][[:alnum:]_]*$', 'foo_1'), true);
  assert.equal(match('^[[:^digit:]]+$', 'abc'), true);
  assert.equal(match('^[[:^digit:]]+$', 'ab1'), false);
  assert.equal(match('^\\d+$', '١٢٣'), false); // \d is ASCII in Go
  assert.equal(match('^\\s$', '\u00a0'), false); // \s is ASCII in Go
  assert.equal(match('^\\w+$', 'café'), false);
  assert.equal(match('[]a]+', ']a]'), true);
  assert.equal(match('[a-]+', 'a-a'), true);
  assert.equal(match('[^a]', 'b'), true);
  assert.equal(match('[\\D]', 'x'), true);
  assert.equal(match('x[\\D]y', 'x5y'), false);
});

test('flags, groups, leftmost-first', () => {
  assert.equal(match('(?i)abc', 'AbC'), true);
  assert.equal(match('(?i)a(?-i)b', 'Ab'), true);
  assert.equal(match('(?i)a(?-i)b', 'AB'), false);
  assert.equal(match('a(?i)b', 'aB'), true);
  const m = compileRegex('(a|ab)(c|bcd)').exec('abcd');
  assert.equal(m.text, 'abcd');
  assert.equal(m.groups[0].text, 'a'); // leftmost-first, not longest
  const named = compileRegex('(?P<word>[a-z]+)-(?<num>[0-9]+)').exec('foo-42');
  assert.equal(named.names.word.text, 'foo');
  assert.equal(named.names.num.text, '42');
  assert.deepEqual(named.groupNames ?? compileRegex('(?P<x>a)').groupNames, ['x']);
  const lazy = compileRegex('a+?').exec('aaa');
  assert.equal(lazy.text, 'a');
  const ung = compileRegex('(?U)a+').exec('aaa');
  assert.equal(ung.text, 'a');
  assert.equal(compileRegex('a{2,3}').exec('aaaa').text, 'aaa');
  assert.equal(match('(?:ab)+$', 'abab'), true);
});

test('escapes and unicode groups', () => {
  assert.equal(match('\\Qa+b\\E', 'a+b'), true);
  assert.equal(match('\\x41\\101', 'AA'), true);
  assert.equal(match('\\x{1F600}', '\u{1F600}'), true);
  assert.equal(match('^\\p{Lu}+$', 'ABC'), true);
  assert.equal(match('^\\p{Greek}+$', 'αβγ'), true);
  assert.equal(match('^\\P{L}+$', '123'), true);
  assert.equal(match('\\bword\\b', 'a word here'), true);
  assert.equal(match('\\Bord', 'word'), true);
});

test('invalid patterns Go refuses', () => {
  for (const p of ['++', '*a', '(abc', '[a-', '[z-a]', '(?=a)', '(a)\\1', 'a+{2}', 'a{1001}',
    'a{2,1}', '\\y', '\\C', '(?x)a', '[[:foo:]]', 'a\\', '(?P<>a)', '\\p{Foo}', 'a**']) {
    assert.equal(valid(p), false, p);
  }
  for (const p of ['', 'a{0}', '(?:)', '[]]', '[^]]', 'a{1000}', '(?i-m:a)', '\\Q\\E']) {
    assert.equal(valid(p), true, p);
  }
});

test('exec from offset and non-participating groups', () => {
  const re = compileRegex('(a)|(b)');
  const m = re.exec('xb', 1);
  assert.equal(m.index, 1);
  assert.equal(m.groups[0], null);
  assert.equal(m.groups[1].text, 'b');
  assert.equal(re.exec('xc'), null);
});
