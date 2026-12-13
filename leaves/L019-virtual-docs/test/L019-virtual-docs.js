// L019-virtual-docs: a package as an object, variables in refs over the rule tree, dynamic dispatch
// (DESIGN.md "Rules and documents").

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query, extra = {}) => rego({ modules, query, ...extra });
const rows = (modules, query, extra) => JSON.parse(run(modules, query, extra)).map((r) => r.bindings);

test('a ref that stops above rules is the extent: every defined child, no functions', () => {
  const modules = ['package test\np := 1\nq := 2 if { false }\ndefault r := 3\nr := 4 if { false }\nf(x) := x'];
  assert.deepEqual(rows(modules, 'x := data.test'), [{ x: { p: 1, r: 3 } }]);
  assert.deepEqual(rows(['package a.b\np := 1', 'package a.c'], 'x := data.a'), [{ x: { b: { p: 1 }, c: {} } }]);
  assert.deepEqual(rows(['package test\nf(x) := x'], 'x := data.test'), [{ x: {} }]);
  const partials = ['package test\np contains 1\nq[k] := 2 if { k := "a" }'];
  assert.deepEqual(rows(partials, 'x := data.test'), [{ x: { p: [1], q: { a: 2 } } }]);
});

test('a variable over nested packages binds to every child package', () => {
  const modules = ['package a.b\np := 1', 'package a.c\np := 2', 'package a.d\nq := 3'];
  assert.deepEqual(rows(modules, 'data.a[k].p = v'), [{ k: 'b', v: 1 }, { k: 'c', v: 2 }]);
  assert.deepEqual(rows(modules, 'x := data[k]'), [{ k: 'a', x: { b: { p: 1 }, c: { p: 2 }, d: { q: 3 } } }]);
  const deep = ['package a.b.c\np := 1', 'package a.b.d\np := 2'];
  assert.deepEqual(rows(deep, 'data.a[k][j].p = v'), [{ j: 'c', k: 'b', v: 1 }, { j: 'd', k: 'b', v: 2 }]);
});

test('a variable over a node the base document stands under binds to base and virtual keys alike', () => {
  const modules = ['package test\np := 1\nq := 2'];
  const extra = { data: '{"test": {"base": 9}}' };
  assert.deepEqual(rows(modules, 'data.test[k] = v', extra), [
    { k: 'base', v: 9 }, { k: 'p', v: 1 }, { k: 'q', v: 2 },
  ]);
  assert.deepEqual(rows(modules, 'data[k] = v', { data: '{"base": 9}' }), [
    { k: 'base', v: 9 }, { k: 'test', v: { p: 1, q: 2 } },
  ]);
});

test('dispatch skips undefined children and keeps ground refs exact', () => {
  const modules = ['package a.b\np := 1 if { false }', 'package a.c\np := 2'];
  assert.deepEqual(rows(modules, 'data.a[k] = v'), [{ k: 'b', v: {} }, { k: 'c', v: { p: 2 } }]);
  assert.deepEqual(rows(modules, 'x := data.a.b.p'), []);
  assert.deepEqual(rows(modules, 'x := data.a.c.p'), [{ x: 2 }]);
  assert.deepEqual(rows(['package test\np := 1\np := 2\nq := 3'], 'x := data.test.q'), [{ x: 3 }]);
  assert.throws(
    () => run(['package test\np := 1\np := 2'], 'x := data.test'),
    (err) => err.code === 'eval_conflict_error',
  );
});
