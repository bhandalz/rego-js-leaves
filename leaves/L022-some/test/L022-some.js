// L022-some: `some x, y`: declared locals and their scope. Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, extra = {}) => rego({ query, ...extra });

function error(query, code, message, extra = {}) {
  assert.throws(() => rego({ query, ...extra }), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('a declared local binds where the body uses it, and the declaration is true', () => {
  assert.equal(
    run('some x; x = 1'),
    '[{"bindings":{"x":1},"expressions":[{"text":"some x","value":true},{"text":"x = 1","value":true}]}]',
  );
  assert.equal(
    run('some x, y; x = 1; y = 2'),
    '[{"bindings":{"x":1,"y":2},"expressions":[{"text":"some x, y","value":true},{"text":"x = 1","value":true},{"text":"y = 2","value":true}]}]',
  );
  assert.equal(
    run('some x; x = input[_]', { input: '[10,20]' }),
    '[{"bindings":{"x":10},"expressions":[{"text":"some x","value":true},{"text":"x = input[_]","value":true}]},'
    + '{"bindings":{"x":20},"expressions":[{"text":"some x","value":true},{"text":"x = input[_]","value":true}]}]',
  );
});

test('a declared local shadows a rule and an import of its name', () => {
  const modules = ['package test\np := 1\nq := x if { some p; p = 2; x := p }'];
  assert.equal(run('data.test.q', { modules }), '[{"expressions":[{"text":"data.test.q","value":2}]}]');
  const imported = ['package test\nimport data.lib.p\nq := x if { some p; p = 2; x := p }'];
  assert.equal(run('data.test.q', { modules: imported }), '[{"expressions":[{"text":"data.test.q","value":2}]}]');
});

test('the head sees the body\'s declared locals', () => {
  const modules = ['package test\np := x if { some x; x = 3 }'];
  assert.equal(run('data.test.p', { modules }), '[{"expressions":[{"text":"data.test.p","value":3}]}]');
});

test('a second declaration, an assignment, and an unused declaration are compile errors', () => {
  error('some x, x; x = 1', 'rego_compile_error', 'var x declared above');
  error('some x; some x; x = 1', 'rego_compile_error', 'var x declared above');
  error('some x; x := 1', 'rego_compile_error', 'var x declared above');
  error('x := 1; some x; x = 1', 'rego_compile_error', 'var x assigned above');
  error('some x; true', 'rego_compile_error', 'declared var x unused');
  error('data.test.p', 'rego_compile_error', 'declared var x unused', {
    modules: ['package test\np if { some x; true }'],
  });
  error('some x; x == 1', 'rego_unsafe_var_error', 'var x is unsafe');
});

test('a root document declared in the query is the local it declares', () => {
  assert.equal(
    run('some input; input = 1'),
    '[{"bindings":{"input":1},"expressions":[{"text":"some input","value":true},{"text":"input = 1","value":true}]}]',
  );
  assert.equal(
    run('some data; data = {"x": 1}; data.x = 1'),
    '[{"bindings":{"data":{"x":1}},"expressions":[{"text":"some data","value":true},'
    + '{"text":"data = {\\"x\\": 1}","value":true},{"text":"data.x = 1","value":true}]}]',
  );
  // Before the declaration the name is still the document.
  assert.equal(
    run('x = input; some input; input = 1', { input: '5' }),
    '[{"bindings":{"input":1,"x":5},"expressions":[{"text":"x = input","value":true},'
    + '{"text":"some input","value":true},{"text":"input = 1","value":true}]}]',
  );
});

test('a root document declared in a module is a shadow error', () => {
  error('data.test.p', 'rego_compile_error', 'variables must not shadow input (use a different variable name)', {
    modules: ['package test\np := x if { some input; input = 1; x := input }'],
  });
  error('data.test.p', 'rego_compile_error', 'variables must not shadow data (use a different variable name)', {
    modules: ['package test\np := x if { some data; data = 1; x := data }'],
  });
  error('data.test.p', 'rego_compile_error', 'variables must not shadow input (use a different variable name)', {
    modules: ['package test\np if { some input; true }'],
  });
});

test('a relation binds a declared variable by the ref that iterates it, either side', () => {
  const input = '{"foos":[2,1,0]}';
  const modules = ['package test\np := foo if { some foo; foo == input.foos[foo] }'];
  assert.equal(run('data.test.p', { modules, input }), '[{"expressions":[{"text":"data.test.p","value":1}]}]');
  assert.equal(
    run('some foo; foo < input.foos[foo]', { input }),
    '[{"bindings":{"foo":0},"expressions":[{"text":"some foo","value":true},{"text":"foo < input.foos[foo]","value":true}]}]',
  );
  assert.equal(
    run('some foo; foo != input.foos[foo]', { input }),
    '[{"bindings":{"foo":0},"expressions":[{"text":"some foo","value":true},{"text":"foo != input.foos[foo]","value":true}]},'
    + '{"bindings":{"foo":2},"expressions":[{"text":"some foo","value":true},{"text":"foo != input.foos[foo]","value":true}]}]',
  );
  assert.equal(run('some foo; foo == input.foos[foo]', { input: '{"foos":["foo"]}' }), '[]');
});

test('some … in is still read whole, and malformed declarations are parse errors', () => {
  assert.equal(
    run('some x in [1,2]'),
    '[{"bindings":{"x":1},"expressions":[{"text":"some x in [1,2]","value":true}]},'
    + '{"bindings":{"x":2},"expressions":[{"text":"some x in [1,2]","value":true}]}]',
  );
  for (const query of ['some 1; true', 'some x.y; true', 'some x,; x = 1', 'some x, y, z in [1]; x = 1', 'not some x; true']) {
    assert.throws(() => run(query), (err) => err.code === 'rego_parse_error');
  }
});

test('a wildcard may be declared', () => {
  assert.equal(
    run('some _, x; x = 1'),
    '[{"bindings":{"x":1},"expressions":[{"text":"some _, x","value":true},{"text":"x = 1","value":true}]}]',
  );
});
