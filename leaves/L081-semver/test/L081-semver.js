// L081-semver: `semver.is_valid` and `semver.compare` (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's:
// Masterminds/semver StrictNewVersion parsing, SemVer 2.0.0 section 11 precedence, build metadata ignored.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const run = (query, strict = false) => rego({ query, strict });
const value = (query) => JSON.parse(run(`x := ${query}`))[0].bindings.x;

test('semver.is_valid: valid versions', () => {
  for (const v of ['0.0.0', '1.2.3', '10.20.30', '1.2.3-alpha', '1.2.3-alpha.1', '1.2.3-0.3.7', '1.2.3-x-y-z.-',
    '1.2.3+build.01', '1.2.3-alpha+001', '18446744073709551615.0.0']) {
    assert.equal(value(`semver.is_valid("${v}")`), true, v);
  }
});

test('semver.is_valid: invalid versions are false, never an error', () => {
  for (const v of ['', '1', '1.2', 'v1.2.3', '01.2.3', '1.02.3', '1.2.03', '1.2.3-01', '1.2.3-alpha.01', '1.2.3-',
    '1.2.3+', '1.2.3-alpha..1', '1.2.3+a..b', '1.2.3.4', '1.2.x', ' 1.2.3', '1.2.3 ', '18446744073709551616.0.0']) {
    assert.equal(value(`semver.is_valid("${v}")`), false, v);
  }
  assert.equal(value('semver.is_valid(1)'), false);
  assert.equal(value('semver.is_valid(null)'), false);
  assert.equal(value('semver.is_valid(["1.2.3"])'), false);
});

test('semver.compare: core precedence and equality', () => {
  assert.equal(value('semver.compare("1.0.0", "2.0.0")'), -1);
  assert.equal(value('semver.compare("2.0.0", "1.0.0")'), 1);
  assert.equal(value('semver.compare("1.0.0", "1.0.0")'), 0);
  assert.equal(value('semver.compare("1.2.3", "1.10.0")'), -1);
  assert.equal(value('semver.compare("1.2.3+01", "1.2.3+2")'), 0);
});

test('semver.compare: pre-release precedence (SemVer section 11)', () => {
  const chain = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11',
    '1.0.0-rc.1', '1.0.0'];
  for (let i = 0; i + 1 < chain.length; i += 1) {
    assert.equal(value(`semver.compare("${chain[i]}", "${chain[i + 1]}")`), -1, `${chain[i]} < ${chain[i + 1]}`);
    assert.equal(value(`semver.compare("${chain[i + 1]}", "${chain[i]}")`), 1);
  }
  assert.equal(value('semver.compare("1.2.3-1", "1.2.3-alpha")'), -1);
  assert.equal(value('semver.compare("1.2.3-99999999999999999999999", "1.2.3-100000000000000000000000")'), -1);
});

test('semver.compare: invalid operands, strict and non-strict', () => {
  assert.throws(() => run('x := semver.compare("1", "1.0.0")', true), (err) => {
    assert.deepEqual([err.name, err.code, err.message],
      ['RegoError', 'eval_builtin_error', 'semver.compare: operand 1: string "1" is not a valid SemVer']);
    return true;
  });
  assert.throws(() => run('x := semver.compare("1.0.0", "1.02.3")', true), /operand 2: string "1\.02\.3" is not a valid SemVer/);
  assert.equal(run('x := semver.compare("1", "1.0.0")'), '[]');
});
