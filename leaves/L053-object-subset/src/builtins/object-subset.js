// L053-object-subset: object.subset(super, sub). Its row is in DESIGN.md "Leaves".
//
// OPA's builtinObjectSubset (v1/topdown/subset.go) dispatches on the operand pair: both objects, both sets, both
// arrays, or an array super with a set sub; every other pairing (a set super with an array sub, an object against
// a set, a scalar reached through input, ...) is the eval_type_error below, in OPA's words. The catalogue already
// refuses a literally scalar operand at compile time; the runtime refusal is for values only known at evaluation.
//
// Objects recurse: every key of sub must stand in super, and its value must be equal or itself a subset — but the
// recursion only descends when both values are objects, both sets, or both arrays (a nested array against a nested
// set is compared for equality only, never as array/set subset). Sets do not recurse: each element of sub must be
// contained in super by value, so a nested set matches only an equal nested set. Arrays do not recurse either: sub
// must appear in super as one contiguous run of equal elements (the empty array appears anywhere, even in the
// empty array). An array super with a set sub counts, for each element of super in order, whether it stands in
// sub, and answers once that count reaches sub's size — OPA's counting, duplicates in super included, so [1, 1]
// counts twice toward {1, 2}; and an empty super never reaches the count, so subset([], set()) is false while
// subset([1], set()) is true.

import { CODES, regoError } from '../core/errors.js';
import { defineBuiltin } from '../core/registry.js';
import { equal, isArray, isObject, isSet } from '../core/value.js';

function objectSubset(superObj, subObj) {
  for (const [key, subValue] of subObj.entries()) {
    if (!superObj.has(key)) return false;
    const superValue = superObj.get(key);
    if (equal(superValue, subValue)) continue;
    if (isObject(superValue) && isObject(subValue)) {
      if (!objectSubset(superValue, subValue)) return false;
    } else if (isSet(superValue) && isSet(subValue)) {
      if (!setSubset(superValue, subValue)) return false;
    } else if (isArray(superValue) && isArray(subValue)) {
      if (!arraySubset(superValue, subValue)) return false;
    } else {
      return false;
    }
  }
  return true;
}

function setSubset(superSet, subSet) {
  for (const elem of subSet.values()) {
    if (!superSet.has(elem)) return false;
  }
  return true;
}

function arraySubset(superArr, subArr) {
  if (subArr.length > superArr.length) return false;
  if (equal(superArr, subArr)) return true;
  let superCursor = 0;
  let subCursor = 0;
  for (;;) {
    if (subCursor === subArr.length) return true;
    if (superCursor + subCursor === superArr.length) return false;
    if (equal(superArr[superCursor + subCursor], subArr[subCursor])) {
      subCursor++;
    } else {
      superCursor++;
      subCursor = 0;
    }
  }
}

function arraySetSubset(superArr, subSet) {
  let unmatched = subSet.size;
  for (const elem of superArr) {
    if (subSet.has(elem)) unmatched--;
    if (unmatched === 0) return true;
  }
  return false;
}

defineBuiltin('object.subset', {
  fn: ([superValue, subValue]) => {
    if (isObject(superValue) && isObject(subValue)) return objectSubset(superValue, subValue);
    if (isSet(superValue) && isSet(subValue)) return setSubset(superValue, subValue);
    if (isArray(superValue) && isArray(subValue)) return arraySubset(superValue, subValue);
    if (isArray(superValue) && isSet(subValue)) return arraySetSubset(superValue, subValue);
    throw regoError(
      CODES.evalType,
      'object.subset: both arguments object.subset must be of the same type or array and set',
    );
  },
});
