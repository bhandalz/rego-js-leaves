// L043-count: count over arrays, objects, sets and strings (code points). Its row is in DESIGN.md "Leaves".
//
// OPA's count (topdown/builtins.go: builtinCount) answers the number of elements of an array, the number of
// keys of an object, the number of elements of a set, and for a string the number of runes — Unicode code
// points, not bytes and not UTF-16 code units, so an astral character counts once and a combining mark counts
// on its own. Any other operand (null, boolean, number) is refused with eval_type_error
// `count: operand 1 must be one of {array, object, set, string} but got <type>`; whether that stops the query
// or leaves the call undefined is the evaluator's strictness, never the builtin's.
//
// L005-eval answers `count` inside the evaluator (eval/eval/builtins.js SIMPLE_BUILTINS) as a stopgap until
// this leaf lands; that stopgap counts a string in UTF-16 code units and leaves a wrong-typed operand merely
// undefined. Registering the table entry alone would never be reached, so this module also retires `count`
// from SIMPLE_BUILTINS: from then on the evaluator's builtin-table path (output argument, strict errors and
// all) calls the function below, which is the form DESIGN.md "Builtins" gives a builtin.

import { SIMPLE_BUILTINS } from '../eval/eval/builtins.js';
import { num } from '../core/number.js';
import { operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isArray, isObject, isSet, isString } from '../core/value.js';

SIMPLE_BUILTINS.delete('count');

defineBuiltin('count', {
  fn: ([value]) => {
    if (isString(value)) return num([...value].length);
    if (isArray(value)) return num(value.length);
    if (isObject(value) || isSet(value)) return num(value.size);
    throw operandTypeError('count', 1, value, 'array', 'object', 'set', 'string');
  },
});
