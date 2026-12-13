# L047-array-concat-slice

Builtins `array.concat`, `array.slice` in `src/builtins/array-concat-slice.js`,
following OPA v1.23.0 (`topdown/builtins.go`: `builtinArrayConcat`, `builtinArraySlice`).

- `array.concat(a, b)` — a's elements followed by b's, in a new array; elements are kept whole
  (nested arrays/objects/sets are not flattened). A non-array operand is `eval_type_error`
  (`array.concat: operand <pos> must be array but got <type>`), operand 1 checked first.
- `array.slice(a, start, stop)` — elements from `start` up to but not including `stop`, both
  indices clamped into `[0, count(a)]`: negative counts as 0 (never from the end), past-the-end
  counts as the end, and `stop` at or before `start` gives `[]`. Fractional indices are refused
  as non-integer operands (`must be integer number but got floating-point number`); huge integer
  indices clamp like any other out-of-range index.

Operand type errors use `src/core/operands.js` in OPA's words. Both are plain `{fn}` builtins;
errors throw and the evaluator decides strict vs undefined.
