// L021-not: Negation: `not expr`, undefined as true. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const input = '{"a":false,"b":1,"s":"x"}';
const run = (query, extra = {}) => rego({ query, input, ...extra });
const holds = (query, extra) =>
  assert.equal(run(query, extra), `[{"expressions":[{"text":${JSON.stringify(query)},"value":true}]}]`);
const fails = (query, extra) => assert.equal(run(query, extra), '[]');

test('a negated expression holds when it is false or undefined', () => {
  holds('not input.a');
  holds('not input.zzz');
  holds('not false');
  fails('not input.b');
  fails('not true');
  fails('not 0');
  fails('not null');
  fails('not input.s');
});

test('a negated call or unification is judged by whether it can hold', () => {
  holds('not 1 = 2');
  fails('not 1 = 1');
  assert.equal(
    run('x := 1; not x = 2'),
    '[{"bindings":{"x":1},"expressions":[{"text":"x := 1","value":true},{"text":"not x = 2","value":true}]}]',
  );
  fails('x := 1; not x = 1');
  holds('not count([1]) = 2');
  fails('not count([1]) = 1');
});

test('nothing binds out of a negation, and bound variables are seen inside', () => {
  assert.equal(
    run('x := "b"; not input[x] = 2'),
    '[{"bindings":{"x":"b"},"expressions":[{"text":"x := \\"b\\"","value":true},{"text":"not input[x] = 2","value":true}]}]',
  );
  fails('x := "b"; not input[x] = 1');
});

test('a set or object term negates as a term', () => {
  fails('not {1, 2}');
  fails('not {}');
  fails('not {"a": 1}');
});

test('the explicit body negates a conjunction, with its own locals', () => {
  holds('not { input.a; input.b }');
  fails('not { input.b; input.b }');
  holds('not { x := input.b; x = 2 }');
  fails('not { x := input.b; x = 1 }');
  fails('y := 1; not { x := input.b; x = y }');
  assert.notEqual(run('y := 2; not { x := input.b; x = y }'), '[]');
});

test('the explicit body is checked like a body', () => {
  assert.throws(() => run('not { nosuchfn(1) = 1 }'), (err) => err.code === 'rego_type_error');
  assert.throws(() => run('not { x := 1; x := 2 }'), (err) => err.code === 'rego_compile_error');
});

test('with modifiers apply inside the negation', () => {
  holds('not input.b = 1 with input as {"b": 2}');
  fails('not input.b = 2 with input as {"b": 2}');
  fails('not { input.a } with input as {"a": true}');
});

test('negation in a rule body', () => {
  const modules = ['package t\np if { not data.t.q }\nq if { false }\n'];
  assert.equal(
    rego({ query: 'data.t.p = x', modules, data: '{}' }),
    '[{"bindings":{"x":true},"expressions":[{"text":"data.t.p = x","value":true}]}]',
  );
});
