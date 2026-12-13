// L017-else: `else` chains on complete rules and functions (DESIGN.md "Rules and documents").
// The first branch whose body holds and whose head is defined answers; undefined branches
// fall through, a `false` value does not, and no branch answering is undefined (or the
// default, when the rule set has one).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query, extra = {}) => rego({ modules, query, ...extra });
const bound = (value) => `[{"bindings":{"x":${value}},"expressions":[{"text":"x := data.t.p","value":true}]}]`;

test('a complete chain falls through undefined branches to the first that answers', () => {
  assert.equal(run(['package t\np if { false } else := true'], 'x := data.t.p'), bound('true'));
  assert.equal(
    run(['package t\np if { false } else if { false } else := "hello"'], 'x := data.t.p'),
    bound('"hello"'),
  );
  assert.equal(
    run(['package t\np := 1 if { false } else := 2 if { false } else := 3 if { true } else := 4'], 'x := data.t.p'),
    bound('3'),
  );
  assert.equal(run(['package t\np if { true } else := false'], 'x := data.t.p'), bound('true'));
  assert.equal(run(['package t\np := 1 if { false } else := 2 if { false }'], 'x := data.t.p'), '[]');
});

test('a false value does not fall through, an undefined head does', () => {
  assert.equal(run(['package t\np := false if { true } else := 2'], 'x := data.t.p'), bound('false'));
  assert.equal(run(['package t\np := input.x if { true } else := 2'], 'x := data.t.p'), bound('2'));
  assert.equal(
    run(['package t\np := input.x if { true } else := 2'], 'x := data.t.p', { input: '{"x":7}' }),
    bound('7'),
  );
  assert.equal(
    run(['package t\np if { input.x } else := false'], 'x := data.t.p', { input: '{"x":false}' }),
    bound('false'),
  );
});

test('else bodies see locals and the documents, and multi-key heads chain', () => {
  assert.equal(
    run(['package t\np := 1 if { false } else := y if { y := input.x + 1 }'], 'x := data.t.p', { input: '{"x":4}' }),
    bound('5'),
  );
  assert.equal(
    run(['package t\np.q := 1 if { false } else := 2 if { false } else := 3'], 'x := data.t.p.q'),
    '[{"bindings":{"x":3},"expressions":[{"text":"x := data.t.p.q","value":true}]}]',
  );
  assert.equal(
    run(['package t\np := q + 1 if { true } else := 0\nq := 10 if { false } else := 20 if { false } else := 30'], 'x := data.t.p'),
    bound('31'),
  );
});

test('a chain behind a default: the chain answers first, the default last', () => {
  assert.equal(
    run(['package t\ndefault p := 9\np := 1 if { false } else := 2'], 'x := data.t.p'),
    bound('2'),
  );
  assert.equal(
    run(['package t\ndefault p := 9\np := 1 if { false } else := 2 if { false }'], 'x := data.t.p'),
    bound('9'),
  );
});

test('function chains, the output argument, and the function default', () => {
  const fn = ['package t\nf(a) := "big" if { a > 10 } else := "mid" if { a > 5 } else := "small"'];
  assert.equal(run(fn, 'x := data.t.f(20)'), '[{"bindings":{"x":"big"},"expressions":[{"text":"x := data.t.f(20)","value":true}]}]');
  assert.equal(run(fn, 'x := data.t.f(7)'), '[{"bindings":{"x":"mid"},"expressions":[{"text":"x := data.t.f(7)","value":true}]}]');
  assert.equal(run(fn, 'data.t.f(3, y)'), '[{"bindings":{"y":"small"},"expressions":[{"text":"data.t.f(3, y)","value":true}]}]');
  assert.equal(run(fn, 'data.t.f(3, "big")'), '[]');
  const undef = ['package t\nf(a) := 1 if { a > 10 } else := 2 if { a > 20 }'];
  assert.equal(run(undef, 'x := data.t.f(5)'), '[]');
  const dflt = ['package t\ndefault f(a) := 9\nf(a) := 1 if { a > 10 } else := 2 if { a > 20 }'];
  assert.equal(run(dflt, 'x := data.t.f(5)'), '[{"bindings":{"x":9},"expressions":[{"text":"x := data.t.f(5)","value":true}]}]');
  const locals = ['package t\nf(a) := 1 if { a > 10 } else := y if { y := a * 2 }'];
  assert.equal(run(locals, 'x := data.t.f(3)'), '[{"bindings":{"x":6},"expressions":[{"text":"x := data.t.f(3)","value":true}]}]');
});

test('conflicts: a chain against another definition, and within one branch', () => {
  assert.throws(
    () => run(['package t\np if { false } else := true\np := false'], 'x := data.t.p'),
    (err) => err.code === 'eval_conflict_error'
      && err.message.startsWith('rule data.t.p produced conflicting values'),
  );
  assert.throws(
    () => run(['package t\nxs := {1, 2}\np := false if { false } else := xs[_]'], 'x := data.t.p'),
    (err) => err.code === 'eval_conflict_error',
  );
  assert.throws(
    () => run(['package t\nf(a) := 1 if { false } else := true\nf(a) := 2 if { false } else := false'], 'x := data.t.f(1)'),
    (err) => err.code === 'eval_conflict_error'
      && err.message.startsWith('function data.t.f produced conflicting values for the same inputs'),
  );
  // The same value twice from one branch agrees with itself.
  assert.equal(run(['package t\np := 1 if { false } else := [1, 1][_]'], 'x := data.t.p'), bound('1'));
});

test('a builtin error in a branch is undefined there, fatal only when strict', () => {
  const mod = ['package t\np := 1 if { x := 1 / 0; x > 0 } else := 2'];
  assert.equal(run(mod, 'x := data.t.p'), bound('2'));
  assert.throws(() => run(mod, 'x := data.t.p', { strict: true }), (err) => err.code === 'eval_builtin_error');
});
