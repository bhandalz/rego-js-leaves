# L058-case-reverse

`lower`, `upper`, `strings.reverse` (weight 2, parent L005-eval).

- `lower`/`upper` are Go's `strings.ToLower`/`ToUpper`: the Unicode simple case
  mapping applied per rune, context-free, one rune out per rune in. Where
  JavaScript's full mapping of a code point is not exactly one code point
  (`ß` → `SS`, `İ` → `i̇`, `ﬀ` → `FF`, `ΐ`), the code point stands unchanged,
  as in Go; per-code-point mapping also avoids the final-sigma context
  (`Σ` always lowers to `σ`).
- `strings.reverse` reverses by rune (code point), not grapheme cluster, so
  combining marks and emoji modifiers move independently.
- A lone surrogate reads as U+FFFD, as Go's UTF-8 decoding of invalid bytes
  would produce.
- Wrong operand type is `eval_type_error` in OPA's words
  (`lower: operand 1 must be string but got number`); `strings.reverse`
  reports under the name `reverse`.
