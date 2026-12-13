// L051-object-remove-filter: `object.remove` and `object.filter`. Its row is in DESIGN.md "Leaves".
//
// OPA's semantics (topdown/builtins.go: builtinObjectRemove, builtinObjectFilter) are flat and top-level only:
// the second operand names the keys — a set's or an array's elements, or an object's keys (its values are
// ignored, however deeply nested they are: object.remove({"a": {"b": {"c": 2}}, "x": 123},
// {"a": {"b": {"foo": "bar"}}}) is {"x": 123}, the whole "a" gone). Keys may be any value, not only strings.
// object.remove drops the named keys that are present (absent keys are no error); object.filter keeps only the
// named keys that are present. Neither recurses into nested objects, and neither mutates its input: the result
// is a fresh object sharing the surviving values.
//
// Operand checks are OPA's, in OPA's words: operand 1 must be an object, operand 2 one of {object, set, array}
// (that order), each an eval_type_error. Whether the error stops the query or leaves the call undefined is the
// evaluator's business (strict), never this module's.

import { operandOf, operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isArray, isObject, isSet, keyOf, objectOf } from '../core/value.js';

/** The key values named by the second operand: set/array elements, or an object's keys. */
function namedKeys(name, keys) {
  if (isSet(keys)) return [...keys.values()];
  if (isArray(keys)) return [...keys];
  if (isObject(keys)) return keys.keys();
  throw operandTypeError(name, 2, keys, 'object', 'set', 'array');
}

function checkOperands(name, obj, keys) {
  operandOf(name, 1, obj, 'object');
  return new Set(namedKeys(name, keys).map(keyOf));
}

defineBuiltin('object.remove', {
  fn: ([obj, keys]) => {
    const drop = checkOperands('object.remove', obj, keys);
    return objectOf(obj.entries().filter(([k]) => !drop.has(keyOf(k))));
  },
});

defineBuiltin('object.filter', {
  fn: ([obj, keys]) => {
    const keep = checkOperands('object.filter', obj, keys);
    return objectOf(obj.entries().filter(([k]) => keep.has(keyOf(k))));
  },
});
