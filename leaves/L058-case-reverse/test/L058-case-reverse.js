// L058-case-reverse: lower, upper (Go's per-rune simple case maps), strings.reverse (by rune).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ modules: ['package test'], query, ...extra });
const value = (query, extra) => JSON.parse(run(`x := ${query}`, extra))[0].bindings.x;

test('lower and upper map ASCII and accented letters', () => {
  assert.equal(value('lower("AbCdEf")'), 'abcdef');
  assert.equal(value('upper("AbCdEf")'), 'ABCDEF');
  assert.equal(value('lower("ÀÉÎÕÜ")'), 'àéîõü');
  assert.equal(value('upper("àéîõü")'), 'ÀÉÎÕÜ');
  assert.equal(value('lower("")'), '');
  assert.equal(value('upper("123 !?")'), '123 !?');
});

test('Go simple mapping, not JavaScript full mapping or context', () => {
  // ß has no simple uppercase: Go keeps it, JS full mapping would give "SS".
  assert.equal(value('upper("straße")'), 'STRAßE');
  // İ (U+0130) has no simple lowercase: Go keeps it, JS would give "i̇".
  assert.equal(value('lower("İ")'), 'İ');
  assert.equal(value('upper("ı")'), 'I');
  // No final-sigma context: Σ always lowers to σ, never ς.
  assert.equal(value('lower("ΟΔΟΣ")'), 'οδοσ');
  assert.equal(value('upper("οδος")'), 'ΟΔΟΣ');
  // Ligatures and ΐ have only full mappings: unchanged.
  assert.equal(value('upper("ﬀ")'), 'ﬀ');
  assert.equal(value('upper("ΐ")'), 'ΐ');
  // One-rune specials still map: ſ -> S, Kelvin sign -> k, Angstrom sign -> å.
  assert.equal(value('upper("ſ")'), 'S');
  assert.equal(value('lower("\u212a")'), 'k');
  assert.equal(value('lower("\u212b")'), 'å');
  // Digraphs: ǆ upper is Ǆ (not titlecase ǅ), ǅ lower is ǆ.
  assert.equal(value('upper("ǆ")'), 'Ǆ');
  assert.equal(value('lower("ǅ")'), 'ǆ');
  // Astral letters map by code point (Deseret).
  assert.equal(value('lower("\u{10400}")'), '\u{10428}');
  assert.equal(value('upper("\u{10428}")'), '\u{10400}');
});

test('strings.reverse reverses by rune, not grapheme', () => {
  assert.equal(value('strings.reverse("bar")'), 'rab');
  assert.equal(value('strings.reverse("")'), '');
  assert.equal(value('strings.reverse("1😀𝛾")'), '𝛾😀1');
  // Combining enclosing keycap and variation selector move on their own.
  assert.equal(value('strings.reverse("2️⃣")'), '⃣️2');
  assert.equal(value('strings.reverse("éx")'), 'x́e');
});

test('operand refusals are eval_type_error in OPA words; non-strict is undefined', () => {
  for (const [expr, message] of [
    ['lower(input.x)', 'lower: operand 1 must be string but got number'],
    ['upper(input.x)', 'upper: operand 1 must be string but got number'],
    ['strings.reverse(input.x)', 'reverse: operand 1 must be string but got number'],
  ]) {
    assert.throws(
      () => run(`x := ${expr}`, { input: '{"x":123}', strict: true }),
      (err) => err.code === 'eval_type_error' && err.message.includes(message),
    );
    assert.equal(run(`x := ${expr}`, { input: '{"x":123}' }), '[]');
  }
  assert.throws(
    () => run('x := strings.reverse(input.x)', { input: '{"x":{"bar":"baz"}}', strict: true }),
    (err) => err.code === 'eval_type_error'
      && err.message.includes('reverse: operand 1 must be string but got object'),
  );
});
