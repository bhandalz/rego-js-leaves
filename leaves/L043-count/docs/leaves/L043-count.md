# L043-count

`count(x)` over arrays, objects, sets and strings, OPA v1.23.0 semantics
(`topdown/builtins.go: builtinCount`).

- Array: number of elements. Object: number of keys (keys of any value).
  Set: number of elements (duplicates already collapsed by value).
- String: number of Unicode code points (Go runes) — not bytes, not UTF-16
  code units. An astral character counts once; a combining mark counts on
  its own (`"e" + U+0301` is 2).
- Any other operand (null, boolean, number) throws `eval_type_error`:
  `count: operand 1 must be one of {array, object, set, string} but got <type>`.
  Strictness is the evaluator's: strict stops the query, non-strict leaves
  the call undefined. An undefined operand never reaches the builtin.

The evaluator's stopgap for `count` (SIMPLE_BUILTINS) counted strings in
UTF-16 units and left wrong-typed operands undefined; this leaf retires that
entry so the builtin-table path (output argument, strict errors) serves the
call, as L015-compare did for the comparison operators.
