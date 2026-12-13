// L055-concat-split: `concat`, `split`, `strings.split_n`. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go: builtinConcat, builtinSplit, builtinStringsSplitN):
// - concat(delim, xs) joins the strings of an array or a set with delim between them. A set is walked in
//   compare() order, as OPA's Foreach walks it sorted; the empty collection gives "".
// - split(s, delim) is Go's strings.Split: every non-overlapping occurrence of delim cuts, empty pieces are
//   kept, a delim that never occurs gives [s], and the empty delim cuts after every rune (so split("", "")
//   is [] while split("", ".") is [""]).
// - strings.split_n(s, delim, n) splits as split does, then keeps the first n pieces when n is positive, the
//   last |n| pieces when n is negative, and no pieces when n is 0; asking for more pieces than there are
//   keeps them all. (It is not Go's strings.SplitN: the kept pieces never contain delim.)
//
// Operand refusals are OPA's words via core/operands.js; a non-integer n is refused as
// `operand 3 must be integer number but got floating-point number` (another type names itself instead).

import { operandElementError, operandError, operandOf } from '../core/operands.js';
import { isInteger, toBigInt } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, typeName } from '../core/value.js';

/** Go strings.Split(s, delim): the empty delim cuts after every code point. */
function goSplit(s, delim) {
  if (delim === '') return [...s];
  return s.split(delim);
}

function concat([delim, xs]) {
  operandOf('concat', 1, delim, 'string');
  operandOf('concat', 2, xs, 'array', 'set');
  const parts = [];
  for (const x of xs) {
    if (typeof x !== 'string') throw operandElementError('concat', 2, xs, x, 'string');
    parts.push(x);
  }
  return parts.join(delim);
}

function split([s, delim]) {
  operandOf('split', 1, s, 'string');
  operandOf('split', 2, delim, 'string');
  return goSplit(s, delim);
}

function splitN([s, delim, n]) {
  operandOf('strings.split_n', 1, s, 'string');
  operandOf('strings.split_n', 2, delim, 'string');
  if (!isNumber(n) || !isInteger(n)) {
    const got = isNumber(n) ? 'floating-point number' : typeName(n);
    throw operandError('strings.split_n', 3, `must be integer number but got ${got}`);
  }
  const parts = goSplit(s, delim);
  const count = toBigInt(n);
  if (count === null) return parts; // |n| past the integer range: more pieces asked for than can exist
  if (count === 0n) return [];
  const keep = count > 0n ? count : -count;
  if (keep >= BigInt(parts.length)) return parts;
  return count > 0n ? parts.slice(0, Number(keep)) : parts.slice(parts.length - Number(keep));
}

defineBuiltin('concat', { fn: concat });
defineBuiltin('split', { fn: split });
defineBuiltin('strings.split_n', { fn: splitN });
