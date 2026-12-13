# L059-search

Registers `contains`, `indexof`, `indexof_n`, `strings.count` in `src/builtins/search.js`,
dependency-free, following OPA v1.23.0 (`topdown/builtins.go`) over Go's `strings` package.

- `contains(haystack, needle)` — Go `strings.Contains`; an empty needle is contained, even in `""`.
- `indexof` / `indexof_n` — code point (rune) index of the first / every non-overlapping match,
  `-1` / `[]` when absent; an empty needle is refused with
  `eval_builtin_error: <name>: empty search character`.
- `strings.count` — Go `strings.Count`, non-overlapping; an empty needle counts one more than the
  haystack's code points.
- Searching code point arrays equals Go's byte search on valid UTF-8 strings, with indices already
  in code points (astral characters count once; no normalization, so a decomposed sequence does not
  match its precomposed form).
- Wrong operand types throw `eval_type_error` in OPA's words via `core/operands.js`
  (`<name>: operand <pos> must be string but got <type>`); strict vs non-strict handling is the
  evaluator's.
