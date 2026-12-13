# L071-urlquery

`urlquery.encode`, `urlquery.decode`, `urlquery.encode_object`, `urlquery.decode_object` — Go's `net/url`,
as OPA v1.23.0 wraps it in `topdown/urlquery.go`.

- **encode** is `url.QueryEscape`: `[A-Za-z0-9-_.~]` stand, space becomes `+`, every other UTF-8 byte is
  `%XX` in uppercase hex.
- **decode** is `url.QueryUnescape`: `+` is a space, `%XX` (either hex case) is a byte; a bad escape is an
  `eval_builtin_error`, `urlquery.decode: invalid URL escape "%xy"` with the `%` and the up-to-two
  characters after it. Decoded bytes that are not valid UTF-8 (Go's acceptance: no overlongs, no
  surrogates, nothing past U+10FFFF) become one U+FFFD per byte.
- **encode_object** builds `url.Values` from an object whose values are strings or arrays/sets of strings
  (one pair per element; set elements in compare() order, array elements in array order; an empty
  array/set contributes no pair) and answers `Values.Encode()`: keys sorted in Go string order,
  `QueryEscape(key)=QueryEscape(value)` joined with `&`. Refusals: non-object operand, non-string key, a
  value that is none of string/array/set, and a non-string element of an array/set value — all
  `eval_type_error` in OPA's operand/element wording. The object is walked in compare() key order without
  stopping at a refusal, so the last refusal met is reported, as OPA's `Foreach` walk does.
- **decode_object** is `url.ParseQuery`: split on `&`, empty pairs skipped, a pair without `=` is a key
  with an empty value, the first `=` separates key from value, `+` and `%XX` unescaped in both. Any pair
  containing `;` is refused (`invalid semicolon separator in query`, checked before unescaping that pair);
  the first error met is the one returned, as an `eval_builtin_error` — never a partial object. The result
  groups each key's values in encounter order: `object[string: array[string]]`.

Non-string operands to encode/decode/decode_object are `eval_type_error`
(`urlquery.<name>: operand 1 must be string but got <type>`). Non-strict, any of these errors leaves the
call undefined, per the evaluator's builtin-error handling.
