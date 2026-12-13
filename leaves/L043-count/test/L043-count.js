// L043-count: count over arrays, objects, sets and strings (code points).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: [], query, ...extra });
const bound = (text, value) =>
  `[{"bindings":{"x":${value}},"expressions":[{"text":${JSON.stringify(text)},"value":true}]}]`;

test('arrays, objects and sets count their elements or keys', () => {
  assert.equal(run('x := count([1, 2, 3, 4])'), bound('x := count([1, 2, 3, 4])', '4'));
  assert.equal(run('x := count([])'), bound('x := count([])', '0'));
  assert.equal(run('x := count([[1], [2, 3], []])'), bound('x := count([[1], [2, 3], []])', '3'));
  assert.equal(run('x := count({"a": 1, "b": 2})'), bound('x := count({"a": 1, "b": 2})', '2'));
  assert.equal(run('x := count({})'), bound('x := count({})', '0'));
  assert.equal(run('x := count({[1, 2]: "a", {3}: "b"})'), bound('x := count({[1, 2]: "a", {3}: "b"})', '2'));
  assert.equal(run('x := count({1, 2, 2, 3})'), bound('x := count({1, 2, 2, 3})', '3'));
  assert.equal(run('x := count(set())'), bound('x := count(set())', '0'));
});

test('strings count code points, not bytes or UTF-16 units', () => {
  assert.equal(run('x := count("abcde")'), bound('x := count("abcde")', '5'));
  assert.equal(run('x := count("")'), bound('x := count("")', '0'));
  assert.equal(run('x := count("åäö")'), bound('x := count("åäö")', '3'));
  assert.equal(run('x := count("😀")'), bound('x := count("😀")', '1'));
  assert.equal(run('x := count("😀a")'), bound('x := count("😀a")', '2'));
  assert.equal(run('x := count("日本語")'), bound('x := count("日本語")', '3'));
  assert.equal(run('x := count("héllo")'), bound('x := count("héllo")', '5'));
  // A combining mark is its own code point: "e" + U+0301 counts 2.
  assert.equal(run('x := count("e\\u0301")'), bound('x := count("e\\u0301")', '2'));
});

test('the output argument binds or checks', () => {
  assert.equal(
    run('count([1, 2], x)'),
    '[{"bindings":{"x":2},"expressions":[{"text":"count([1, 2], x)","value":true}]}]',
  );
  assert.equal(run('count("abc", 3)'), '[{"expressions":[{"text":"count(\\"abc\\", 3)","value":true}]}]');
  assert.equal(run('count("abc", 2)'), '[]');
});

test('a wrong-typed operand is the eval_type_error, strict or undefined', () => {
  for (const [input, got] of [['{"foo":null}', 'null'], ['{"foo":5}', 'number'], ['{"foo":true}', 'boolean']]) {
    assert.throws(
      () => run('x := count(input.foo)', { input, strict: true }),
      (err) => err.code === 'eval_type_error'
        && err.message === `count: operand 1 must be one of {array, object, set, string} but got ${got}`,
    );
    assert.equal(run('x := count(input.foo)', { input }), '[]');
  }
  // An undefined operand stays undefined, even strict: the builtin is never reached.
  assert.equal(run('x := count(input.missing)', { input: '{}', strict: true }), '[]');
});
