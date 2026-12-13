// L059-search: contains, indexof, indexof_n, strings.count (code point indices). Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go): contains is Go strings.Contains (an empty needle is contained, even in "");
// indexof/indexof_n refuse an empty needle with eval_builtin_error `<name>: empty search character` and otherwise
// report the code point (rune) index of each non-overlapping match, -1 / [] when there is none; strings.count is
// Go strings.Count, non-overlapping, an empty needle counting one more than the haystack's code points. Searching
// code point arrays is Go's byte search on valid UTF-8 strings, with indices already in code points. Wrong operand
// types throw through core/operands.js in OPA's words; strictness is the evaluator's business.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

function operands(name, [haystack, needle]) {
  return [[...operandOf(name, 1, haystack, 'string')], [...operandOf(name, 2, needle, 'string')]];
}

/** Code point index of `needle` in `haystack` at or after `from`, or -1. `needle` is non-empty. */
function find(haystack, needle, from) {
  outer: for (let i = from; i + needle.length <= haystack.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return i;
  }
  return -1;
}

defineBuiltin('contains', {
  fn: (args) => {
    const [haystack, needle] = operands('contains', args);
    return needle.length === 0 || find(haystack, needle, 0) !== -1;
  },
});

defineBuiltin('indexof', {
  fn: (args) => {
    const [haystack, needle] = operands('indexof', args);
    if (needle.length === 0) throw builtinError('indexof', 'empty search character');
    return num(find(haystack, needle, 0));
  },
});

defineBuiltin('indexof_n', {
  fn: (args) => {
    const [haystack, needle] = operands('indexof_n', args);
    if (needle.length === 0) throw builtinError('indexof_n', 'empty search character');
    const out = [];
    for (let from = 0; ;) {
      const i = find(haystack, needle, from);
      if (i === -1) return out;
      out.push(num(i));
      from = i + needle.length;
    }
  },
});

defineBuiltin('strings.count', {
  fn: (args) => {
    const [haystack, needle] = operands('strings.count', args);
    if (needle.length === 0) return num(haystack.length + 1);
    let count = 0;
    for (let from = 0; ;) {
      const i = find(haystack, needle, from);
      if (i === -1) return num(count);
      count++;
      from = i + needle.length;
    }
  },
});
