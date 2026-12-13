// L052-object-union: object.union, object.union_n (the recursive merge). Its row is in DESIGN.md "Leaves".
//
// OPA's object.union(a, b) merges two objects recursively: a key present in both takes the recursive union of
// its two values when both are objects, and b's value otherwise — the right operand wins every conflict that
// is not object-against-object, however deep. Keys may be any value; sameness of keys is value equality
// (core/value.js keyOf, behind RegoObject). object.union_n folds the same merge left to right over an array
// of objects, so later elements win over earlier ones; the empty array unions to the empty object.
//
// Operand refusals are OPA's words (core/operands.js): a non-object operand of object.union is
// `object.union: operand <pos> must be object but got <type>`; object.union_n's operand must be an array of
// objects, an element that is not an object refused as `... must be array of objects but got array
// containing <type>`. Both are eval_type_error; whether that stops the query or leaves the call undefined is
// the evaluator's business.

import { operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { EMPTY_OBJECT, RegoObject, objectOf } from '../core/value.js';

/** The recursive merge of two objects: both-object values merge, every other conflict takes b's value. */
function union(a, b) {
  if (a.size === 0) return b;
  if (b.size === 0) return a;
  const pairs = [];
  for (const [key, value] of a.entries()) {
    if (!b.has(key)) {
      pairs.push([key, value]);
    } else {
      const other = b.get(key);
      pairs.push([key, value instanceof RegoObject && other instanceof RegoObject ? union(value, other) : other]);
    }
  }
  for (const [key, value] of b.entries()) {
    if (!a.has(key)) pairs.push([key, value]);
  }
  return objectOf(pairs);
}

defineBuiltin('object.union', {
  fn: ([a, b]) => union(operandOf('object.union', 1, a, 'object'), operandOf('object.union', 2, b, 'object')),
});

defineBuiltin('object.union_n', {
  fn: ([list]) => {
    operandOf('object.union_n', 1, list, 'array');
    let merged = EMPTY_OBJECT;
    for (const item of list) {
      if (!(item instanceof RegoObject)) throw operandElementError('object.union_n', 1, list, item, 'object');
      merged = union(merged, item);
    }
    return merged;
  },
});
