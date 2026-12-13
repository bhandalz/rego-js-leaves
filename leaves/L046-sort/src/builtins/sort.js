// L046-sort: `sort`. Its row is in DESIGN.md "Leaves".
//
// OPA's sort (topdown/builtins.go: builtinSort, catalogue `(any<array[any], set[any]>) => array[any]`)
// answers the elements of an array or a set as an array in ast.Compare order, the total order of values
// (null < boolean < number < string < array < object < set, then within the type) — core/value.js's
// compare(), the same order L015-compare's operators read. A set already iterates in that order, so its
// values() is the answer as it stands; an array is copied and sorted (the operand is never mutated, and
// equal elements keep their input order, as OPA's stable sort of the array's elements does). Any other
// operand type is refused in OPA's words; whether that stops the query or only leaves the call undefined
// is the evaluator's business, never this builtin's.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, compare, isSet } from '../core/value.js';

defineBuiltin('sort', {
  fn: ([x]) => {
    operandOf('sort', 1, x, 'array', 'set');
    return arrayOf(isSet(x) ? x.values() : [...x].sort(compare));
  },
});
