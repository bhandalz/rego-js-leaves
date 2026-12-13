// L050-object-get-keys: object.get (a key or a path), object.keys. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go: builtinObjectGet, builtinObjectKeys): object.get's second operand is a
// single key of any value, or an array read as a path of keys walked from the object: an object step looks
// the key up, an array step takes a number index, and any step that cannot be taken (missing key, index out
// of range or not a whole number, a scalar or set in the way) answers the default instead of failing. An
// empty path answers the object itself. A non-array key is looked up whole; an array key wrapped in a path
// ([k] with k an array) walks one step with that array as the key. object.keys answers the set of the
// object's keys (any values), iterated in compare() order. Operand 1 of both must be an object, refused in
// OPA's words via core/operands.js; literal wrong types are caught earlier by the catalogue compile check.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoObject, setOf } from '../core/value.js';
import { RegoNumber, isInteger, toBigInt } from '../core/number.js';

function objectGet([obj, key, def]) {
  operandOf('object.get', 1, obj, 'object');
  if (!Array.isArray(key)) {
    const v = obj.get(key);
    return v === undefined ? def : v;
  }
  let curr = obj;
  for (const step of key) {
    if (curr instanceof RegoObject) {
      const v = curr.get(step);
      if (v === undefined) return def;
      curr = v;
    } else if (Array.isArray(curr)) {
      if (!(step instanceof RegoNumber) || !isInteger(step)) return def;
      const i = toBigInt(step);
      if (i === null || i < 0n || i >= BigInt(curr.length)) return def;
      curr = curr[Number(i)];
    } else {
      return def;
    }
  }
  return curr;
}

function objectKeys([obj]) {
  operandOf('object.keys', 1, obj, 'object');
  return setOf(obj.keys());
}

defineBuiltin('object.get', { fn: objectGet });
defineBuiltin('object.keys', { fn: objectKeys });
