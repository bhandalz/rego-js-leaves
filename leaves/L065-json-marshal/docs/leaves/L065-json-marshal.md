# L065-json-marshal

`json.marshal(x)` is Go's `encoding/json` Marshal over the operand's `ast.Value`, and
`marshal(value)` exports that text for the leaves below (L066 first).

- A set marshals as the array of its elements in compare() order, nested anywhere; the empty
  set is `[]`.
- An object is written in compare() order of its keys. A non-string key is written as that
  key's own JSON text, so `{1: "a", "1": "b"}` writes both `"1"` pairs, number key first.
- A number keeps its text: `1.0`, `1e3` and `-0` marshal as written (computed numbers arrive
  already canonical from the arithmetic leaf, e.g. `1e109 / 1e100` as `1000000000`).
- Strings use Go's encoder escaping, HTML escaping included: `<`, `>`, `&` become `\u003c`,
  `\u003e`, `\u0026`; U+2028/U+2029 become `\u2028`/`\u2029`; `\n`, `\r`, `\t` are named and
  every other control character is `\u00xx` (`\b` is `\u0008`, `\f` is `\u000c`). DEL and
  non-ASCII stand as themselves.
- The operand is `any`: nothing is refused and marshaling never fails.

Known limits: none in scope. `json.marshal_with_options` is L066, built on `marshal`.
