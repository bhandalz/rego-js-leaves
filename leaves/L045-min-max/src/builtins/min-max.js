// L045-min-max: `max`, `min` over arrays and sets. Its row is in DESIGN.md "Leaves".
//
// OPA's aggregates (topdown/builtins.go: builtinMax, builtinMin over ast.Max / ast.Min) take an array or a set and
// answer its greatest / least element under the total order of values (ast.Compare: null < boolean < number <
// string < array < object < set, then within the type) — core/value.js's compare(). The element itself stands as
// the answer, spelling and all: of equal elements (1 and 1.0) the first met wins, as OPA's fold keeps the incumbent
// unless a later element compares strictly greater (resp. less). An empty array or set is undefined, not an error:
// the call returns undefined, so a rule headed by it is undefined and a literal containing it is undefined. Any
// other operand type is refused in OPA's words, `max: operand 1 must be one of {array, set} but got <type>`.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { compare, isSet } from '../core/value.js';

function extreme(name, operand, sign) {
  operandOf(name, 1, operand, 'array', 'set');
  const elements = isSet(operand) ? operand.values() : operand;
  let best;
  for (const element of elements) {
    if (best === undefined || compare(element, best) * sign > 0) best = element;
  }
  return best;
}

defineBuiltin('max', { fn: ([operand]) => extreme('max', operand, 1) });
defineBuiltin('min', { fn: ([operand]) => extreme('min', operand, -1) });
