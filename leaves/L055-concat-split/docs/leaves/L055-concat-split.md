# L055-concat-split

`concat`, `split`, `strings.split_n` per OPA v1.23.0 (`topdown/builtins.go`).

- `concat(delim, xs)` joins the strings of an array or a set with `delim` between them; a set is walked in
  `compare()` order (OPA's sorted `Foreach`), the empty collection gives `""`. A non-string element is
  `eval_type_error: concat: operand 2 must be array of strings but got array containing <type>` (likewise
  `set of strings`); a non-collection is `operand 2 must be one of {array, set} but got <type>`.
- `split(s, delim)` is Go's `strings.Split`: non-overlapping cuts, empty pieces kept, no occurrence gives
  `[s]`, `split("", ".")` is `[""]`, and the empty delim cuts after every code point (`split("", "")` is
  `[]`, astral characters stay whole).
- `strings.split_n(s, delim, n)` splits as `split` does, then keeps the first `n` pieces for positive `n`,
  the last `|n|` for negative `n`, none for `0`, and all of them when `|n|` exceeds the piece count. It is
  not Go's `strings.SplitN` — kept pieces never contain the delim. A non-integer `n` is
  `eval_type_error: strings.split_n: operand 3 must be integer number but got floating-point number`
  (another type names itself); integer-valued floats (`2.0`, `1e30`) are integers.

Operand type refusals use `core/operands.js` wording; strictness is the evaluator's, as everywhere.
