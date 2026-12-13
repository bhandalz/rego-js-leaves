// L095-annotations: METADATA comment blocks (DESIGN.md "Compile stages"): YAML read and validated, scopes and
// placement, the annotation errors. Valid annotations do not change evaluation (the metadata builtins are L096).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (modules, query = 'data.t.p = x') => rego({ modules, query });
const one = '[{"bindings":{"x":1},"expressions":[{"text":"data.t.p = x","value":true}]}]';
const compileError = (modules, message) => assert.throws(
  () => run(modules),
  (err) => err.code === 'rego_compile_error' && err.message === message,
);

test('package and rule annotations attach with default scopes', () => {
  const modules = ['# METADATA\n# description: The suite\npackage t\n\n# METADATA\n# title: P\n# authors:\n# - The OPA contributors\n# - name: Jane\n#   email: jane@example.com\np := 1\n'];
  assert.equal(run(modules), one);
});

test('every field shape parses: flow, block scalars, schemas, custom, related resources', () => {
  const modules = [`package t
# METADATA
# title: "Quoted: title"
# description: |
#   line one
#   line two
# organizations: [acme, globex]
# related_resources:
# - ref: data.t.q
#   description: the other rule
# - https://example.com/docs
# schemas:
# - input: {type: object}
# entrypoint: true
# custom:
#   nested: {a: [1, 2.5, true, null]}
p := 1
`];
  assert.equal(run(modules), one);
});

test('document and subpackages scopes in their places', () => {
  assert.equal(run(['package t\n# METADATA\n# scope: document\np := 1\n']), one);
  assert.equal(run(['# METADATA\n# scope: subpackages\npackage t\np := 1\n']), one);
});

test('invalid scope, unknown field, and wrong field types are compile errors', () => {
  compileError(['package t\n# METADATA\n# scope: bogus\np := 1\n'], 'invalid scope: bogus');
  compileError(
    ['package t\n# METADATA\n# bogus: 1\np := 1\n'],
    'failed to parse annotation: yaml: unmarshal errors: field bogus not found in type ast.Annotation',
  );
  compileError(
    ['package t\n# METADATA\n# title: [1]\np := 1\n'],
    'failed to parse annotation: yaml: unmarshal errors: cannot unmarshal !!seq into string',
  );
  compileError(
    ['package t\n# METADATA\n# entrypoint: yes-please\np := 1\n'],
    'failed to parse annotation: yaml: unmarshal errors: cannot unmarshal !!str into bool',
  );
  compileError(['package t\n# METADATA\n# custom: [1]\np := 1\n'], 'custom annotation must be an object');
  compileError(
    ['package t\n# METADATA\n# schemas:\n# - input: {}\n#   data: {}\np := 1\n'],
    'schema annotation must specify exactly one of input or data',
  );
});

test('placement: orphan and scope/placement mismatches are compile errors', () => {
  compileError(['package t\np := 1\n# METADATA\n# title: orphan\n'], 'annotation not attached to a rule');
  compileError(
    ['# METADATA\n# scope: rule\npackage t\np := 1\n'],
    'rule annotations must be attached to a rule',
  );
  compileError(
    ['package t\n# METADATA\n# scope: package\np := 1\n'],
    'package annotations must be attached to a package',
  );
  compileError(
    ['# METADATA\n# entrypoint: true\npackage t\np := 1\n'],
    'entrypoint annotations must be attached to a rule or document',
  );
});

test('malformed YAML is a compile error; plain comments are ignored', () => {
  assert.throws(
    () => run(['package t\n# METADATA\n# title: [unclosed\np := 1\n']),
    (err) => err.code === 'rego_compile_error' && err.message.startsWith('failed to parse annotation: yaml:'),
  );
  assert.equal(run(['package t\n# just a comment\n# title: not metadata\np := 1\n']), one);
  assert.equal(run(['package t\n# METADATA\np := 1\n']), one);
});
