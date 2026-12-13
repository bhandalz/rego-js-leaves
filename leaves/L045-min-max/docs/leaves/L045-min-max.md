# L045-min-max

`max` and `min` over arrays and sets (weight 2, parents L015-compare, L014-collections).

## Semantics (OPA v1.23.0)

- The operand must be an array or a set; anything else is refused with
  `eval_type_error: max: operand 1 must be one of {array, set} but got <type>`
  (likewise `min`). Non-strict, the call is undefined instead.
- The answer is the greatest (`max`) / least (`min`) element under OPA's total
  order of values (`ast.Compare`: null < boolean < number < string < array <
  object < set, then within the type), via `core/value.js`'s `compare()`.
  Numbers compare exactly (past float64 precision).
- The element itself stands as the answer: of equal elements (`1` and `1.0`)
  the first met wins, matching OPA's fold, which keeps the incumbent unless a
  later element compares strictly greater (resp. less). For a set, elements
  are met in `compare()` order, so the answer is simply its last / first
  element in that order.
- An empty array or set is **undefined**, not an error: the call returns
  `undefined`, so a rule headed by it is undefined and an array/object literal
  containing it is undefined.

## Files

- `src/builtins/min-max.js` — both builtins, one shared fold.
- `test/L045-min-max.js` — numbers, cross-type order, equal-element spelling,
  empty-collection undefined, operand refusal wording (strict and non-strict).

## Verification

- `node --test test/*.js`: 32/32 pass.
- `tools/run.mjs --cases examples` (2,172 cases): 667 results vs 651 stub
  baseline; exactly 18 records changed — 16 L045 examples now match expect
  (ex3/ex9 need unlanded L026-array-compr, ex12 needs L021-not, unchanged),
  2 downstream cases (L046-sort.ex9, L052-object-union.ex23) progress to
  their own unlanded leaf. Zero regressions.
