// L038-arith: Arithmetic: `+ - * / %` and unary minus, exact over arbitrary-precision numbers, set difference, the
// text of a result. Its row is in DESIGN.md "Leaves".
//
// OPA's topdown/arithmetic.go over math/big, as this design's exact decimals: a number is a signed bigint
// coefficient at a decimal scale (value = coeff x 10^-scale, from core/number.js's decimalOf), so plus, minus and
// mul are exact at any precision (49649733057 + 1, 0.1 + 0.2 = 0.3, integers past 2^53). Division is exact when the
// quotient terminates within 30 fractional digits and otherwise the double OPA prints (1/3 = 0.3333333333333333).
// A computed number's text is the plain decimal of its exact value with trailing fractional zeros trimmed: 1.0 + 1
// prints 2, 1.50 + 0 prints 1.5, -0 prints 0. Remainder is integer remainder taking the dividend's sign (-5 % 3 = -2,
// 5 % -3 = 2) and accepts integral floats (4.0 % 3 = 1); a non-integral operand is "modulo on floating-point
// number" and a zero divisor "modulo by zero". Minus over two sets is set difference; a mismatched second operand
// is the eval_type_error of the examples ({1} - 1: operand 2 must be set but got number).
//
// L005-eval answered these five names inside the evaluator (eval/eval/builtins.js SIMPLE_BUILTINS) as a stopgap
// until this leaf lands; that stopgap left set difference undefined and remainder's errors in its own words.
// Registering the table entries alone would never be reached, so this module also retires the five names from
// SIMPLE_BUILTINS, as L015-compare did for its six.

import { SIMPLE_BUILTINS } from '../eval/eval/builtins.js';
import { decimalOf, isInteger, num, toFloat } from '../core/number.js';
import { builtinError, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, isSet, setOf } from '../core/value.js';

const NAMES = ['plus', 'minus', 'mul', 'div', 'rem'];
for (const name of NAMES) SIMPLE_BUILTINS.delete(name);

// A number as {coeff, scale}: value = coeff x 10^-scale, coeff a signed bigint.
function scaledOf(n) {
  const d = decimalOf(n);
  if (d.sign === 0) return { coeff: 0n, scale: 0n };
  const scale = BigInt(d.digits.length) - d.exp;
  return { coeff: BigInt(d.sign) * BigInt(d.digits), scale };
}

function numberOfScaled({ coeff, scale }) {
  if (coeff === 0n) return num('0');
  let c = coeff;
  let s = scale;
  while (s > 0n && c % 10n === 0n) {
    c /= 10n;
    s -= 1n;
  }
  const neg = c < 0n;
  const digits = (neg ? -c : c).toString();
  let text;
  if (s <= 0n) text = digits + '0'.repeat(Number(-s));
  else if (BigInt(digits.length) > s) text = `${digits.slice(0, digits.length - Number(s))}.${digits.slice(digits.length - Number(s))}`;
  else text = `0.${'0'.repeat(Number(s) - digits.length)}${digits}`;
  return num(neg ? `-${text}` : text);
}

function numberOperand(name, pos, v) {
  if (!isNumber(v)) throw operandTypeError(name, pos, v, 'number');
  return v;
}

function sumOf(a, b, sign) {
  const x = scaledOf(a);
  const y = scaledOf(b);
  const scale = x.scale > y.scale ? x.scale : y.scale;
  const cx = x.coeff * 10n ** (scale - x.scale);
  const cy = y.coeff * 10n ** (scale - y.scale);
  return numberOfScaled({ coeff: cx + sign * cy, scale });
}

// add(a, b): the RegoNumber a + b.
export function add(a, b) {
  return sumOf(numberOperand('plus', 1, a), numberOperand('plus', 2, b), 1n);
}

// subtract(a, b): the RegoNumber a - b.
export function subtract(a, b) {
  return sumOf(numberOperand('minus', 1, a), numberOperand('minus', 2, b), -1n);
}

// multiply(a, b): the RegoNumber a * b.
export function multiply(a, b) {
  const x = scaledOf(numberOperand('mul', 1, a));
  const y = scaledOf(numberOperand('mul', 2, b));
  return numberOfScaled({ coeff: x.coeff * y.coeff, scale: x.scale + y.scale });
}

// divide(a, b): the RegoNumber a / b; throws div's errors.
export function divide(a, b) {
  numberOperand('div', 1, a);
  numberOperand('div', 2, b);
  if (decimalOf(b).sign === 0) throw builtinError('div', 'divide by zero');
  const x = scaledOf(a);
  const y = scaledOf(b);
  // Exact when the quotient terminates soon; else the double OPA prints.
  const coeff = x.coeff * 10n ** 30n;
  const scale = 30n + x.scale - y.scale;
  if (coeff % y.coeff === 0n) return numberOfScaled({ coeff: coeff / y.coeff, scale });
  const q = toFloat(a) / toFloat(b);
  if (!Number.isFinite(q)) {
    // A quotient past the doubles (1e400 / 1e-400): the exact value at 30 significant digits.
    return numberOfScaled({ coeff: coeff / y.coeff, scale });
  }
  return num(q);
}

// An integral number's remainder modulo an integral divisor, by modular arithmetic on its decimal form, so an
// operand like 1e1000000 never builds its million digits. The sign is the dividend's (bigint % already is).
function remainder(a, b) {
  if (!isInteger(a) || !isInteger(b)) throw builtinError('rem', 'modulo on floating-point number');
  const db = decimalOf(b);
  if (db.sign === 0) throw builtinError('rem', 'modulo by zero');
  const divisor = BigInt(db.digits) * 10n ** (db.exp - BigInt(db.digits.length));
  const da = decimalOf(a);
  if (da.sign === 0) return num('0');
  const zeros = da.exp - BigInt(da.digits.length);
  let r = BigInt(da.digits) % divisor;
  let base = 10n % divisor;
  let e = zeros;
  while (e > 0n) {
    if (e & 1n) r = (r * base) % divisor;
    base = (base * base) % divisor;
    e >>= 1n;
  }
  return num(BigInt(da.sign) * r);
}

function minusValue(a, b) {
  if (isSet(a)) {
    if (!isSet(b)) throw operandTypeError('minus', 2, b, 'set');
    return setOf([...a].filter((v) => !b.has(v)));
  }
  if (!isNumber(a)) throw operandTypeError('minus', 1, a, 'number', 'set');
  return subtract(a, b);
}

defineBuiltin('plus', { fn: ([a, b]) => add(a, b) });
defineBuiltin('minus', { fn: ([a, b]) => minusValue(a, b) });
defineBuiltin('mul', { fn: ([a, b]) => multiply(a, b) });
defineBuiltin('div', { fn: ([a, b]) => divide(a, b) });
defineBuiltin('rem', {
  fn: ([a, b]) => remainder(numberOperand('rem', 1, a), numberOperand('rem', 2, b)),
});
