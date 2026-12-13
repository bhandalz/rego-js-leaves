// L034-rule-conflicts: rule conflicts at compile time (DESIGN.md "Compile stages"). Kinds mixed on one
// path, several defaults, and arities that differ are OPA's one rego_type_error,
// `conflicting rules <path> found`; a rule defined twice by `:=` is no compile conflict.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query = 'data.test', extra = {}) => rego({ modules, query, ...extra });
const conflict = (path) => (err) => err.code === 'rego_type_error'
  && err.message === `conflicting rules ${path} found`;

test('several defaults for one rule conflict, complete or function, across modules too', () => {
  assert.throws(
    () => run(['package test\ndefault p := 1\ndefault p := 2\np := 3 if { input.x }']),
    conflict('data.test.p'),
  );
  assert.throws(
    () => run(['package test\ndefault p := 1\ndefault p := 2']),
    conflict('data.test.p'),
  );
  assert.throws(
    () => run(['package test\ndefault f(x) := 1\ndefault f(x) := 2\nf(x) := x if { x > 0 }']),
    conflict('data.test.f'),
  );
  assert.throws(
    () => run([
      'package test\ndefault p := 1\np := 3 if { input.x }',
      'package test\ndefault p := 2',
    ]),
    conflict('data.test.p'),
  );
  assert.throws(
    () => run(['package test\ndefault p.q := 1\ndefault p.q := 2']),
    conflict('data.test.p.q'),
  );
});

test('function definitions whose arities differ conflict, the default among them', () => {
  assert.throws(
    () => run(['package test\nf(x) := x\nf(x, y) := x + y']),
    conflict('data.test.f'),
  );
  assert.throws(
    () => run(['package test\ndefault f(x) := 0\nf(x, y) := x + y']),
    conflict('data.test.f'),
  );
  assert.throws(
    () => run(['package test\nf() := 1\nf(x) := x']),
    conflict('data.test.f'),
  );
  assert.throws(
    () => run(['package a.b\nf.g(x) := x\nf.g(x, y) := x'], 'data.a'),
    conflict('data.a.b.f.g'),
  );
  assert.throws(
    () => run(['package test\nf(x) := 1', 'package test\nf(x, y) := 2']),
    conflict('data.test.f'),
  );
});

test('kinds mixed on one path conflict, an object key named in the path', () => {
  assert.throws(() => run(['package test\np := 1\np contains 2']), conflict('data.test.p'));
  assert.throws(
    () => run(['package test\np := {}\np[k] := 1 if { k := "a" }']),
    conflict('data.test.p[k]'),
  );
  assert.throws(
    () => run(['package test\ndefault p := 1\np contains 2']),
    conflict('data.test.p'),
  );
  assert.throws(() => run(['package test\nf(x) := x\nf := 1']), conflict('data.test.f'));
});

test('the first conflicting set in source order is the one reported', () => {
  assert.throws(
    () => run(['package test\ndefault z := 1\ndefault z := 2\nf(x) := x\nf(x, y) := x']),
    conflict('data.test.z'),
  );
  assert.throws(
    () => run(['package test\nf(x) := x\nf(x, y) := x\ndefault z := 1\ndefault z := 2']),
    conflict('data.test.f'),
  );
});

test('agreeing definitions compile: one default, one arity, one kind, children beside a rule', () => {
  assert.equal(
    run(['package test\ndefault p := 1\np := 2 if { input.x }'], 'data.test.p', { input: '{}' }),
    '[{"expressions":[{"text":"data.test.p","value":1}]}]',
  );
  assert.equal(
    run(['package test\ndefault f(x) := 0\nf(x) := x if { x > 0 }'], 'x := data.test.f(-1)'),
    '[{"bindings":{"x":0},"expressions":[{"text":"x := data.test.f(-1)","value":true}]}]',
  );
  assert.equal(
    run(['package test\np contains 1\np contains 2'], 'data.test.p'),
    '[{"expressions":[{"text":"data.test.p","value":[1,2]}]}]',
  );
  assert.equal(
    run(['package test\np.q := 1\np.r := 2'], 'data.test.p'),
    '[{"expressions":[{"text":"data.test.p","value":{"q":1,"r":2}}]}]',
  );
  assert.equal(
    run(['package test\np := {"q": 1}\np.q := 2'], 'data.test.p'),
    '[{"expressions":[{"text":"data.test.p","value":{"q":1}}]}]',
  );
});
