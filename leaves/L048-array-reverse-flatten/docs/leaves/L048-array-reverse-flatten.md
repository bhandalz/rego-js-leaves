# L048-array-reverse-flatten

`array.reverse`, `array.flatten` (OPA v1.23.0, `topdown/builtins.go`:
`builtinArrayReverse`, `builtinArrayFlatten`), in
`src/builtins/array-reverse-flatten.js`.

- Both take one operand, which must be an array. Anything else throws
  `eval_type_error: <name>: operand 1 must be array but got <type>` via
  `core/operands.js`; strictness (error vs. undefined) is the evaluator's
  business. A literal wrong-type operand is caught earlier by the catalogue
  compile check, as in OPA. An undefined operand leaves the call undefined.
- `array.reverse(xs)` answers a new array with the elements in reverse
  order; the operand is never mutated.
- `array.flatten(xs)` splices each element that is itself an array into the
  result and keeps every other element as it stands — exactly one level.
  Arrays nested inside a spliced element stay nested; sets, objects and
  strings are ordinary elements and are never spread. `[]` and `[[]]`
  flatten to `[]`.
