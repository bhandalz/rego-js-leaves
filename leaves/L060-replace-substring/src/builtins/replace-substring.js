// L060-replace-substring: `replace`, `strings.replace_n` and `substring`. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 semantics (topdown/builtins.go: builtinReplace, builtinReplaceN, builtinSubstring):
//
// - replace(s, old, new) is Go's strings.ReplaceAll: non-overlapping matches, left to right; an empty `old`
//   matches before every rune and at the end.
// - strings.replace_n(patterns, s) is Go's strings.NewReplacer over the pattern object's pairs in key order
//   (an object's iteration order): at each position the first pattern in that order that matches wins (not
//   the longest), replaced output is never re-scanned, and an empty pattern inserts at every rune boundary
//   while a non-empty match at the same position still applies after the insertion. A non-string key or
//   value in the pattern object is an eval_type_error in OPA's words.
// - substring(s, start, length) counts runes (code points), not bytes or UTF-16 units: a negative start is
//   an eval_builtin_error ("negative offset"), a start past the end gives "", a negative length takes the
//   remainder, and a length past the end is clamped. Fractional start/length are refused as non-integer
//   operands, in the words other integer operands use.

import { operandError, operandOf, builtinError } from '../core/operands.js';
import { isInteger, toBigInt, decimalOf } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';

/** The code points of `s` as an array of strings (Go's []rune, lone surrogates kept whole). */
const runesOf = (s) => [...s];

function replaceAll(s, old, replacement) {
  if (old !== '') return s.split(old).join(replacement);
  // Go: an empty old matches before every rune and at the end (once, for the empty string).
  const runes = runesOf(s);
  if (runes.length === 0) return replacement;
  return replacement + runes.join(replacement) + replacement;
}

defineBuiltin('replace', {
  fn: ([s, old, replacement]) => {
    operandOf('replace', 1, s, 'string');
    operandOf('replace', 2, old, 'string');
    operandOf('replace', 3, replacement, 'string');
    return replaceAll(s, old, replacement);
  },
});

defineBuiltin('strings.replace_n', {
  fn: ([patterns, s]) => {
    operandOf('strings.replace_n', 1, patterns, 'object');
    const pairs = [];
    let empty = null;
    for (const [key, value] of patterns.entries()) {
      if (typeof key !== 'string') {
        throw operandError('strings.replace_n', 1, 'non-string key found in pattern object');
      }
      if (typeof value !== 'string') {
        throw operandError('strings.replace_n', 1, 'non-string value found in pattern object');
      }
      if (key === '') empty = value;
      else pairs.push([key, value]);
    }
    operandOf('strings.replace_n', 2, s, 'string');

    const runes = runesOf(s);
    // UTF-16 offset of each rune boundary, plus the end.
    const offsets = [0];
    for (const rune of runes) offsets.push(offsets[offsets.length - 1] + rune.length);

    let out = '';
    let i = 0;
    while (i < runes.length) {
      if (empty !== null) out += empty;
      const at = offsets[i];
      const hit = pairs.find(([old]) => s.startsWith(old, at));
      if (hit === undefined) {
        out += runes[i];
        i += 1;
      } else {
        out += hit[1];
        // Advance past the matched text, counted in runes.
        i += runesOf(hit[0]).length;
      }
    }
    if (empty !== null) out += empty;
    return out;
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

defineBuiltin('substring', {
  fn: ([s, startValue, lengthValue]) => {
    operandOf('substring', 1, s, 'string');
    const start = integerOperand('substring', 2, startValue);
    const length = integerOperand('substring', 3, lengthValue);
    if (start < 0) throw builtinError('substring', 'negative offset');
    const runes = runesOf(s);
    if (start >= runes.length) return '';
    if (length < 0) return runes.slice(start).join('');
    return runes.slice(start, start + length).join('');
  },
});
