// L035-type-check: the type checker (DESIGN.md "Compile stages" and "The catalogue"). Arguments
// against builtin declarations, rule and function result types, undefined functions, and the
// rego_type_error each raises, beside near twins that compile.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query, extra = {}) => rego({ modules, query, ...extra });
const typeError = (modules, query, message, extra = {}) => assert.throws(
  () => run(modules, query, extra),
  (err) => err.code === 'rego_type_error' && err.message === message,
);

test('an undefined function, and a defined one beside it', () => {
  typeError([], 'foo(1)', 'undefined function foo');
  typeError(['package test\np := foo(1)'], 'data.test.p', 'undefined function foo');
  assert.equal(
    run(['package test\nf(x) := x + 1'], 'data.test.f(1)'),
    '[{"expressions":[{"text":"data.test.f(1)","value":2}]}]',
  );
});

test('builtin arguments against the catalogue declarations', () => {
  typeError([], 'x := "a"; x + 1', 'plus: invalid argument(s)');
  typeError([], 'object.get([1], "a", 2)', 'object.get: invalid argument(s)');
  typeError([], 'sum(["a"])', 'sum: invalid argument(s)');
  typeError([], 'concat(",", [1, 2])', 'concat: invalid argument(s)');
  typeError([], 'x := "abc"; sort(x)', 'sort: invalid argument(s)');
  typeError([], 'count([1], "x")', 'count: invalid argument(s)');
  assert.equal(run([], 'count([1, 2])'), '[{"expressions":[{"text":"count([1, 2])","value":2}]}]');
  assert.equal(run([], 'x := "a"; count(x)'), '[{"bindings":{"x":"a"},"expressions":[{"text":"x := \\"a\\"","value":true},{"text":"count(x)","value":1}]}]');
});

test('a variable takes the type of its binding, through patterns and calls', () => {
  typeError([], '[a, b] := [1, "x"]; count(a)', 'count: invalid argument(s)');
  typeError([], 'x := count([1]); x == "a"', 'match error');
  typeError([], 'x = 1; x = "a"', 'match error');
  typeError([], '[x, x] = [1, "a"]', 'match error');
  assert.equal(run([], '[x, y] := [1]'), '[]');
  assert.equal(run([], '{"a": 1} = {"a": 1, "b": 2}'), '[]');
});

test('equality of types that cannot meet is a match error', () => {
  typeError([], '1 == "a"', 'match error');
  typeError([], '{"a": 1} == {"a": 1, "b": 2}', 'match error');
  typeError([], 'x := 1; x == "a"', 'match error');
  assert.equal(run([], '1 < "a"'), '[{"expressions":[{"text":"1 < \\"a\\"","value":true}]}]');
});

test('rule and function result types reach their use sites', () => {
  typeError(['package test\nf(x) := "a"\nq := f(1) + 1'], 'data.test.q', 'plus: invalid argument(s)');
  typeError(['package test\np := {"a": 1}\nq := p.b'], 'data.test.q', 'undefined ref: data.test.p.b');
  typeError(['package test\np contains "a"\nq := sum(p)'], 'data.test.q', 'sum: invalid argument(s)');
  assert.equal(
    run(['package test\np := {"a": [1, 2]}\nq := p.a[0] + 1'], 'data.test.q'),
    '[{"expressions":[{"text":"data.test.q","value":2}]}]',
  );
});

test('a function argument is not checked against its inferred type', () => {
  // An argument no definition matches is undefined, as in OPA: only builtin calls and the
  // function's result type are checked.
  assert.equal(run(['package test\nf(x) := x + 1'], 'data.test.f("a")'), '[]');
  assert.equal(run(['package test\nf(x) := x.a'], 'data.test.f(1)'), '[]');
  assert.equal(run(['package test\nf([a, b]) := a + b'], 'data.test.f([1, 2, 3])'), '[]');
  assert.equal(run(['package test\nf({"k": v}) := v'], 'data.test.f({"k": 1, "j": 2})'), '[]');
  assert.equal(
    run(['package test\nf(x) := x + 1\nf(x) := x'], 'data.test.f("a")'),
    '[{"expressions":[{"text":"data.test.f(\\"a\\")","value":"a"}]}]',
  );
});

test('a declaration result is not refined, and object declarations merge', () => {
  // sort and json.marshal_with_options are later leaves: not implemented here, but the type
  // checker must not refuse them first.
  for (const query of ['sort([1], x); x == ["a"]', 'x := json.marshal_with_options(1, {})']) {
    assert.throws(() => run([], query), (err) => err.code !== 'rego_type_error');
  }
  assert.equal(run([], 'eq(1)'), '[]');
});

test('a ref into a known type that cannot resolve is an undefined ref', () => {
  typeError([], 'x := {"a": 1}; x.b', 'undefined ref: x.b');
  typeError([], 'x := [1, 2]; x[5]', 'undefined ref: x[5]');
  typeError([], 'x := 1; x[0]', 'undefined ref: x[0]');
  assert.equal(run([], 'input.a.b.c == 1', { input: '{"a":{"b":{"c":1}}}' }),
    '[{"expressions":[{"text":"input.a.b.c == 1","value":true}]}]');
  assert.equal(run(['package test\np[0] := 1'], 'data.test.p[0] = x'),
    '[{"bindings":{"x":1},"expressions":[{"text":"data.test.p[0] = x","value":true}]}]');
});
