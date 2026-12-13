# L079-glob

`glob.match(pattern, delimiters, match)` and `glob.quote_meta(x)`, to gobwas/glob semantics as OPA
v1.23.0 uses them.

- `*` matches any run of non-delimiter characters, `**` any run at all, `?` one non-delimiter
  character; a run of stars reads as super wildcards plus a leftover single one.
- `[...]` is a character class with `a-z` ranges and `[!...]` negation; `{a,b}` is alternatives,
  nesting and empty alternatives included; `\` escapes the next character into a literal.
- A null delimiters argument means no delimiters; an array names them (every character of every
  element), and an empty array falls back to OPA's default delimiter `.`.
- `glob.quote_meta` backslash-escapes the meta characters `\ * ? [ ] { } ,` so the result is a
  pattern matching its argument literally.
- Operand type failures are `eval_type_error` in OPA's operand wording; a malformed pattern is
  `eval_builtin_error` with gobwas's message (`unexpected end of input`, `unexpected token …`).
