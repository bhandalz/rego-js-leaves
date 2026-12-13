# L060-replace-substring

Builtins `replace`, `strings.replace_n`, `substring` in `src/builtins/replace-substring.js`,
following OPA v1.23.0 (`topdown/builtins.go`: `builtinReplace`, `builtinReplaceN`, `builtinSubstring`).

- `replace(s, old, new)` — Go `strings.ReplaceAll`: non-overlapping, left to right; empty `old`
  matches before every rune and at the end (once for the empty string).
- `strings.replace_n(patterns, s)` — Go `strings.NewReplacer` over the pattern object's pairs in
  key order: first pattern in that order matching at a position wins (not the longest), output is
  never re-scanned, an empty pattern inserts at every rune boundary and a non-empty match at the
  same position still applies after the insertion. Non-string key/value in the pattern object is
  `eval_type_error` (`strings.replace_n: operand 1 non-string key/value found in pattern object`).
- `substring(s, start, length)` — counts runes (code points). Negative start is
  `eval_builtin_error` (`substring: negative offset`); start past the end gives `""`; negative
  length takes the remainder; length past the end is clamped. Fractional start/length are refused
  as non-integer operands.

Operand type errors use `src/core/operands.js` in OPA's words. All three are plain `{fn}` builtins;
errors throw and the evaluator decides strict vs undefined.
