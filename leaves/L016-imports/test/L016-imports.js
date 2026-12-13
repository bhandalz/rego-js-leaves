// L016-imports: `import data.…` and `import input.…`, with and without `as`, the no-op imports, their errors.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query = 'x := data.test.p', extra = {}) => rego({ modules, query, ...extra });
const bound = (value) =>
  `[{"bindings":{"x":${value}},"expressions":[{"text":"x := data.test.p","value":true}]}]`;

function compileError(modules, message, extra = {}) {
  assert.throws(() => run(modules, 'x := data.test.p', extra), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', 'rego_compile_error', message]);
    return true;
  });
}

test('data and input imports resolve, with and without an alias', () => {
  assert.equal(run(['package a\nq := 1', 'package test\nimport data.a\np := a.q']), bound('1'));
  assert.equal(run(['package a.b\nc := 7', 'package test\nimport data.a.b.c\np := c']), bound('7'));
  assert.equal(run(['package a\nq := 1', 'package test\nimport data.a as lib\np := lib.q']), bound('1'));
  assert.equal(run(['package test\nimport input.x\np := x'], 'x := data.test.p', { input: '{"x":5}' }), bound('5'));
  assert.equal(
    run(['package test\nimport input.x.y as z\np := z'], 'x := data.test.p', { input: '{"x":{"y":9}}' }),
    bound('9'),
  );
  // An undefined imported input path is undefined, not an error.
  assert.equal(run(['package test\nimport input.x\np := x'], 'x := data.test.p', { input: '{}' }), '[]');
  assert.equal(run(['package test\nimport input.x\np if { not x }'], 'x := data.test.p', { input: '{}' }), bound('true'));
});

test('an imported function is callable by its imported name', () => {
  const lib = 'package a\nf(v) := v + 1';
  assert.equal(run([lib, 'package test\nimport data.a.f\np := f(1)']), bound('2'));
  assert.equal(run([lib, 'package test\nimport data.a as lib\np := lib.f(1)']), bound('2'));
  assert.equal(run([lib, 'package test\nimport data.a.f as g\np := g(1)']), bound('2'));
});

test('the import wins over a rule of the same name; a local wins over the import', () => {
  assert.equal(
    run(['package other\nq := 1', 'package test\nimport data.other.q\nq := 2\np := q']),
    bound('1'),
  );
  assert.equal(run(['package a\nq := 1', 'package test\nimport data.a\np := a if { a := 5 }']), bound('5'));
  assert.equal(run(['package a\nq := 1', 'package test\nimport data.a\nf(a) := a\np := f(7)']), bound('7'));
  // Imports are per module: the alias does not leak into a sibling module of the same package.
  assert.throws(
    () => run(['package test\nimport data.a\np := a.q', 'package test\nr := a.q', 'package a\nq := 1'], 'x := data.test'),
    (err) => err.code === 'rego_unsafe_var_error',
  );
});

test('the no-op imports are accepted and introduce no name', () => {
  for (const imp of [
    'rego.v1', 'rego.v2', 'future.keywords', 'future.keywords.in', 'future.keywords.every',
    'future.keywords.contains', 'future.keywords.if', 'future.keywords.not',
    'future.keywords.and', 'future.keywords.or',
  ]) {
    assert.equal(run([`package test\nimport ${imp}\np := 1`]), bound('1'), imp);
  }
});

test('import errors', () => {
  compileError(
    ['package test\nimport data.a\nimport data.a\np := 1'],
    'import must not shadow import data.a',
  );
  compileError(
    ['package test\nimport data.a as z\nimport input.b as z\np := 1'],
    'import must not shadow import data.a as z',
  );
  compileError(['package test\nimport rego.v1\nimport rego.v1\np := 1'], 'import must not shadow import rego.v1');
  compileError(['package test\nimport data.a as input\np := 1'], 'import must not shadow input');
  compileError(['package test\nimport input.x as data\np := 1'], 'import must not shadow data');
  compileError(['package test\nimport input\np := 1'], 'import must not shadow input');
  compileError(['package test\nimport data\np := 1'], 'import must not shadow data');
  compileError(
    ['package test\nimport future.keywords.bogus\np := 1'],
    'unexpected import path, must be one of: {future.keywords, future.keywords.and, future.keywords.contains, '
      + 'future.keywords.every, future.keywords.if, future.keywords.in, future.keywords.not, future.keywords.or}, '
      + 'got: future.keywords.bogus',
  );
  compileError(
    ['package test\nimport rego.v9\np := 1'],
    'unexpected import path, must be one of: {rego.v1, rego.v2}, got: rego.v9',
  );
  compileError(['package test\nimport data.a[x]\np := 1'], 'unexpected import path, got: data.a[x]');
});
