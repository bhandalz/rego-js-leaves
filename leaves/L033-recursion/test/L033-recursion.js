// L033-recursion: rules and functions that depend on themselves (DESIGN.md "Compile stages").
// A cycle of the rule graph that starts at a complete rule or a function is refused at compile
// time, however long it is and whether or not the query touches it, in OPA's words.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query, extra = {}) => rego({ modules, query, ...extra });
const recursive = (message) => (err) => err.code === 'rego_recursion_error' && err.message === message;

test('a complete rule on itself, and two on each other', () => {
  assert.throws(
    () => run(['package test\np := p'], 'data.test.p'),
    recursive('rule data.test.p is recursive: data.test.p -> data.test.p'),
  );
  assert.throws(
    () => run(['package test\np := q\nq := p'], 'data.test.p'),
    recursive('rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.p'),
  );
});

test('a longer cycle is refused at compile time, touched or not', () => {
  const modules = ['package test\np := q\nq := r\nr := s\ns := p'];
  const message = 'rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.r -> data.test.s -> data.test.p';
  assert.throws(() => run(modules, 'data.test.p'), recursive(message));
  assert.throws(() => run(modules, '1'), recursive(message));
});

test('functions that call themselves, directly and around a cycle', () => {
  assert.throws(
    () => run(['package test\nf(x) := f(x)'], 'data.test.f(1)'),
    recursive('rule data.test.f is recursive: data.test.f -> data.test.f'),
  );
  const modules = ['package test\nf(x) := g(x)\ng(x) := h(x)\nh(x) := f(x)'];
  assert.throws(
    () => run(modules, '1'),
    recursive('rule data.test.f is recursive: data.test.f -> data.test.g -> data.test.h -> data.test.f'),
  );
});

test('a cycle through a partial rule and a complete rule', () => {
  const modules = ['package test\np := count(q)\nq contains 1 if { r }\nr := p'];
  assert.throws(
    () => run(modules, 'data.test.p'),
    recursive('rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.r -> data.test.p'),
  );
});

test('a variable segment makes the cycle only possible, and says why', () => {
  assert.throws(
    () => run(['package test\np := data.test[x]'], 'data.test.p'),
    recursive('rule data.test.p may be recursive: data.test.p -> data.test.p (data.test[x] refers to data.test.p if x is "p")'),
  );
});

test('negation and comprehensions carry the dependency', () => {
  const negated = ['package test\np if { not q }\nq if { not r }\nr if { not p }'];
  assert.throws(
    () => run(negated, 'data.test.p'),
    recursive('rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.r -> data.test.p'),
  );
  const compr = ['package test\np := [q]\nq := [r]\nr := [p]'];
  assert.throws(
    () => run(compr, 'data.test.p'),
    recursive('rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.r -> data.test.p'),
  );
});

test('no cycle, no error: chains, diamonds and siblings', () => {
  assert.equal(
    run(['package test\np := q + r\nq := s\nr := s\ns := 1'], 'data.test.p'),
    '[{"expressions":[{"text":"data.test.p","value":2}]}]',
  );
  assert.equal(
    run(['package test\np.q := 1\np.r := p.q'], 'data.test.p.r'),
    '[{"expressions":[{"text":"data.test.p.r","value":1}]}]',
  );
});
