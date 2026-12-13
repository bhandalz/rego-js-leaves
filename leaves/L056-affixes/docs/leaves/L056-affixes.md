# L056-affixes

`startswith`, `endswith`, `strings.any_prefix_match`, `strings.any_suffix_match`
(`src/builtins/affixes.js`), per OPA v1.23.0 `topdown/builtins.go`.

- `startswith(s, prefix)` / `endswith(s, suffix)`: Go `strings.HasPrefix`/`HasSuffix`;
  an empty affix always matches. Non-string operands refuse with `eval_type_error`
  (`<name>: operand <pos> must be string but got <type>`).
- `strings.any_prefix_match(a, b)` / `strings.any_suffix_match(a, b)`: each side is a
  string or an array/set of strings; true iff some left string starts (ends) with some
  right string. Empty collections never match; an empty affix matches any string.
- Both operands are validated whole before matching (OPA's `getStringSliceArg`): a
  non-string element refuses the call even if an earlier pair already matched.
  Refusals: `operand <pos> must be one of {string, set, array} but got <type>`, or
  `operand <pos> must be array of strings but got array containing <type>` (likewise set).

Known limit: matching is over JS strings; for the valid UTF-8 strings Rego values hold,
prefix/suffix relations agree with Go's byte-wise test.
