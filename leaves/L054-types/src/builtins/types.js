// L054-types: is_array, is_boolean, is_null, is_number, is_object, is_set, is_string, type_name. Its row is in
// DESIGN.md "Leaves".
//
// OPA's type builtins (topdown/builtins.go: builtinIsArray and kin, builtinTypeName) read the type of one
// value and answer about it: each is_* is true exactly when the operand's type is the named one, and
// type_name answers the type's name. The catalogue declares every operand `any` and the results boolean /
// string, so no operand is ever refused and none of these throws: a value of the "wrong" type is simply
// `false`, never an error and never undefined (an undefined operand is the evaluator's business and never
// reaches here). core/value.js's typeName() is OPA's ast.ValueName, so each builtin is one reading of it.

import { defineBuiltin } from '../core/registry.js';
import { typeName } from '../core/value.js';

for (const name of ['array', 'boolean', 'null', 'number', 'object', 'set', 'string']) {
  defineBuiltin(`is_${name}`, { fn: ([v]) => typeName(v) === name });
}

defineBuiltin('type_name', { fn: ([v]) => typeName(v) });
