// L036-interpolation: template strings (DESIGN.md "Tokens", "The AST"). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => JSON.parse(rego({ query, ...extra })).map((r) => r.bindings ?? {});
const value = (query, extra) => run(query, extra).map((b) => b.x);

test('text, escapes and primitive values', () => {
  assert.deepEqual(value('x = $""'), ['']);
  assert.deepEqual(value('x = $"foo bar baz"'), ['foo bar baz']);
  assert.deepEqual(value('x = $"\\t\\n\\""'), ['\t\n"']);
  assert.deepEqual(value('x = $"\\{42} \\{{42}"'), ['{42} {42']);
  assert.deepEqual(value('x = $"\u0041\u00e9"'), ['Aé']);
  assert.deepEqual(value('x = $"{42}, {13.37}, {true}, {"foo"}, {null}"'), ['42, 13.37, true, foo, null']);
  assert.deepEqual(value('x = $"a}b $5 100%"'), ['a}b $5 100%']);
});

test('collection values in Rego text', () => {
  assert.deepEqual(value('x = $"{{}}, {{42}}, {set()}, {[1, "a"]}, {{"b": 1, "a": 2}}"'),
    ['{}, {42}, set(), [1, "a"], {"a": 2, "b": 1}']);
});

test('undefined parts and nested templates', () => {
  assert.deepEqual(value('x = $"{input.x}, {data.y}"'), ['<undefined>, <undefined>']);
  assert.deepEqual(value('x = $"{$"a{1}"} {$"{$"b"}"}"'), ['a1 b']);
  assert.deepEqual(value('x = $"{$"{data.a}"}"'), ['<undefined>']);
});

test('variables, refs and several values', () => {
  assert.deepEqual(value('x = 42; y = $"{x}"').length, 1);
  assert.deepEqual(run('x = $"{input.xs[_]}"', { input: '{"xs":[1,2]}' }), [{ x: '1' }, { x: '2' }]);
  assert.deepEqual(run('x = $"{input.xs[_]}-{input.xs[_]}"', { input: '{"xs":[1,2]}' }).length, 4);
});

test('the raw multi-line form', () => {
  assert.deepEqual(value('x = $``'), ['']);
  assert.deepEqual(value('x = $`foo\n{1 + 2} \\{x} \\n`'), ['foo\n3 {x} \\n']);
  assert.deepEqual(value('x = $`{input.x}`'), ['<undefined>']);
});

test('a template as a function argument pattern', () => {
  const modules = ['package test\n\np := f("foo bar")\n\nf($"{x} {input.y}") := x if {\n x = "foo"\n}\n'];
  assert.deepEqual(run('data.test.p = x', { modules, input: '{"y":"bar"}' }), [{ x: 'foo' }]);
});

test('parse errors', () => {
  for (const query of ['x = $"\\q"', 'x = $"abc', 'x = $"{}"', 'x = $"{y := 1}"', 'x = $"{1; 2}"']) {
    assert.throws(() => rego({ query }), (err) => err.code === 'rego_parse_error', query);
  }
});
