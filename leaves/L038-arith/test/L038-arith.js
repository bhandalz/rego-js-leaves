// L038-arith: arithmetic builtins (DESIGN.md "Leaves"). Expected outcomes are OPA v1.23.0's.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { add, divide, multiply, subtract } from '../src/builtins/arith.js';
import { num } from '../src/core/number.js';

const run = (query, strict = false) => rego({ query, strict });
const x = (query, strict) => JSON.parse(run(query, strict)).map((r) => r.bindings?.x);
const text = (query) => run(query).match(/"x":([^}]+)/)?.[1];

function builtinError(query, code, message) {
  assert.throws(() => run(query, true), (err) => {
    assert.deepEqual([err.name, err.code, err.message], ['RegoError', code, message]);
    return true;
  });
}

test('plus, minus, mul exact', () => {
  assert.deepEqual(x('x := 1 + 2'), [3]);
  assert.deepEqual(x('x := 49649733057 + 1'), [49649733058]);
  assert.deepEqual(x('x := 0.1 + 0.2'), [0.3]);
  assert.deepEqual(x('x := 123456789123456789 * 9'), [1111111102111111101]);
  assert.equal(text('x := 9007199254740993 + 1'), '9007199254740994');
  assert.deepEqual(x('x := 1.50 + 0'), [1.5]);
  assert.deepEqual(x('x := 5 - 8'), [-3]);
  assert.deepEqual(x('x := -5'), [-5]);
  assert.deepEqual(x('x := 2.5 * 4'), [10]);
  assert.deepEqual(x('x := 1e3 + 1'), [1001]);
});

test('divide', () => {
  assert.deepEqual(x('x := 7 / 2'), [3.5]);
  assert.deepEqual(x('x := 1 / 3'), [0.3333333333333333]);
  assert.deepEqual(x('x := 2 / 3'), [0.6666666666666666]);
  assert.deepEqual(x('x := 10 / 4'), [2.5]);
  assert.deepEqual(x('x := -7 / 2'), [-3.5]);
  builtinError('x := 1 / 0', 'eval_builtin_error', 'div: divide by zero');
  builtinError('x := 1 / 0.0', 'eval_builtin_error', 'div: divide by zero');
  assert.deepEqual(x('x := 1 / 0'), []);
});

test('remainder', () => {
  assert.deepEqual(x('x := 7 % 4'), [3]);
  assert.deepEqual(x('x := -5 % 3'), [-2]);
  assert.deepEqual(x('x := 5 % -3'), [2]);
  assert.deepEqual(x('x := 4.0 % 3'), [1]);
  assert.equal(text('x := 123456789123456789 % 97'), String(123456789123456789n % 97n));
  builtinError('x := 7 % 0', 'eval_builtin_error', 'rem: modulo by zero');
  builtinError('x := 1.1 % 1', 'eval_builtin_error', 'rem: modulo on floating-point number');
  builtinError('x := 1 % 1.1', 'eval_builtin_error', 'rem: modulo on floating-point number');
});

test('set difference and minus type errors', () => {
  assert.deepEqual(x('x := {1, 2, 3, 4} - {1, 3}'), [[2, 4]]);
  assert.deepEqual(x('x := {1, 2} - {1, 2}'), [[]]);
  builtinError('x := {1} - 1', 'eval_type_error', 'minus: operand 2 must be set but got number');
  builtinError('x := 1 - {1}', 'eval_type_error', 'minus: operand 2 must be number but got set');
  assert.throws(() => rego({ query: 'x := input + 1', input: '"a"', strict: true }),
    /plus: operand 1 must be number but got string/);
});

test('exports', () => {
  assert.equal(add(num('1.5'), num('2.25')).text, '3.75');
  assert.equal(subtract(num('1'), num('2')).text, '-1');
  assert.equal(multiply(num('1e20'), num('1e20')).text, '1' + '0'.repeat(40));
  assert.equal(divide(num('1'), num('8')).text, '0.125');
  assert.throws(() => divide(num('1'), num('0')), /div: divide by zero/);
});
