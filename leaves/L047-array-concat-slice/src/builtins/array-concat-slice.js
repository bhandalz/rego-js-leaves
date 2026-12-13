// L047-array-concat-slice: array.concat, array.slice. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go: builtinArrayConcat, builtinArraySlice):
// - array.concat(a, b) is a's elements followed by b's, in a new array; either operand not an array is an
//   eval_type_error in OPA's words (operand 1 checked before operand 2).
// - array.slice(a, start, stop) is the elements from start up to but not including stop, with both indices
//   clamped into [0, count(a)]: a negative index counts as 0 (never from the end), an index past the end
//   counts as the end, and stop at or before start gives the empty array. Fractional indices are refused
//   as non-integer operands, in the words other integer operands use; huge integer indices clamp like
//   any other out-of-range index.

import { operandError, operandOf } from '../core/operands.js';
import { decimalOf, isInteger, toBigInt } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';

defineBuiltin('array.concat', {
  fn: ([a, b]) => {
    operandOf('array.concat', 1, a, 'array');
    operandOf('array.concat', 2, b, 'array');
    return [...a, ...b];
  },
});

/** An integer operand as a JS number clamped to ±Infinity, refusing fractions in OPA's integer words. */
function integerOperand(name, pos, value) {
  operandOf(name, pos, value, 'number');
  if (!isInteger(value)) {
    throw operandError(name, pos, 'must be integer number but got floating-point number');
  }
  const big = toBigInt(value);
  if (big === null) return decimalOf(value).sign < 0 ? -Infinity : Infinity;
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) return Infinity;
  if (big < -BigInt(Number.MAX_SAFE_INTEGER)) return -Infinity;
  return Number(big);
}

defineBuiltin('array.slice', {
  fn: ([a, startValue, stopValue]) => {
    operandOf('array.slice', 1, a, 'array');
    const start = integerOperand('array.slice', 2, startValue);
    const stop = integerOperand('array.slice', 3, stopValue);
    const clamp = (index) => Math.min(Math.max(index, 0), a.length);
    const from = clamp(start);
    const to = clamp(stop);
    return to <= from ? [] : a.slice(from, to);
  },
});
