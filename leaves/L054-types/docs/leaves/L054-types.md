# L054-types

`is_array`, `is_boolean`, `is_null`, `is_number`, `is_object`, `is_set`, `is_string`, `type_name`
(weight 2, parent L014-collections).

Each `is_*` answers whether the operand's type is the named one; `type_name` answers the type's name:
`null`, `boolean`, `number`, `string`, `array`, `object`, or `set`. The catalogue declares every operand
`any`, so no operand is refused: a type mismatch is `false`, never an error (strict mode included) and
never undefined. An undefined operand stays undefined through the evaluator and never reaches the builtin.

Implementation is one reading of `core/value.js`'s `typeName()` (OPA's `ast.ValueName`) per builtin,
registered in `src/builtins/types.js`. No known gaps.
