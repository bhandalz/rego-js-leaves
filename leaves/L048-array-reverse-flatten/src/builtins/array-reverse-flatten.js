// L048-array-reverse-flatten: array.reverse, array.flatten. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go: builtinArrayReverse, builtinArrayFlatten): both take one operand, which
// must be an array — anything else is refused with eval_type_error `<name>: operand 1 must be array but got
// <type>` (core/operands.js, OPA's words; strictness is the evaluator's business, so these always throw).
// array.reverse answers a new array holding the elements in reverse order; the operand is never mutated
// (values here are frozen anyway). array.flatten splices each element that is itself an array into the
// result and keeps every other element as it stands — exactly one level: an array nested inside a spliced
// element stays nested, and sets/objects/strings are elements like any other, never spread. An empty
// operand (or one of empty arrays) flattens/reverses to the empty array.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray } from '../core/value.js';

defineBuiltin('array.reverse', {
  fn: ([xs]) => arrayOf([...operandOf('array.reverse', 1, xs, 'array')].reverse()),
});

defineBuiltin('array.flatten', {
  fn: ([xs]) => {
    const out = [];
    for (const item of operandOf('array.flatten', 1, xs, 'array')) {
      if (isArray(item)) out.push(...item);
      else out.push(item);
    }
    return arrayOf(out);
  },
});
