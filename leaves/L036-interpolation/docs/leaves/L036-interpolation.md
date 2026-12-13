# L036-interpolation

Template strings `$"…{expr}…"` and the raw, multi-line $`…{expr}…`.

- The `$` lexeme (`interpolation/lex.js`) reads the whole string into one `template` token whose value is
  `{parts, multiline}`: decoded text as strings, each template expression as `{expr}` holding its source.
  `\{` is a literal `{` in both forms; the quoted form otherwise takes a JSON string's escapes (and refuses
  a raw newline or control character, as a string does), the raw form takes every other character as
  written, newlines included. An expression's closing brace is found counting nested braces and stepping
  over strings, raw strings, nested template strings and comments.
- The parse function (`interpolation/parse.js`) reads each expression as one term through the parser core
  (a one-literal query), so calls, refs, collections and nested templates inside it parse as anywhere;
  assignment, unification and several literals are parse errors. Each `_` is renamed apart. A `with`
  modifier is kept on the term for the evaluator.
- The evaluator (`interpolation/eval.js`) writes the parts left to right under what earlier parts bound: a
  string value as itself, any other value in its Rego text (`core/text.js`), an expression with no value
  as `<undefined>`. A template string is therefore never undefined, and one whose expression takes several
  values takes several strings. `internal.template_string` joins an array of parts the same way.
- Matching a template against a known string (a function argument pattern) reads the literal parts off the
  string, takes each expression's written text, and binds a bare unbound variable part to the text between
  the literal parts around it.
