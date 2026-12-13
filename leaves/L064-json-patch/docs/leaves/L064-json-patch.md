# L064-json-patch

`json.patch(doc, patches)` applies RFC 6902 operations (`add`, `remove`, `replace`, `move`,
`copy`, `test`) in order over Rego values; `json.pointer_escape(s)` escapes `~` as `~0` and `/`
as `~1`.

Paths are JSON Pointer strings (OPA also accepts them without the leading slash, e.g. `foo/b`)
or arrays of keys, so composite keys and set elements are addressable. Sets are addressed by
element value: adding to a set requires the value to equal the final path segment, and nested
operations rewrite the containing element. Array indices must be canonical (`0`, `1`, ...; `-`
only appends on `add`). Any failure — missing path, bad index, failed `test`, moving a value
into its own child, malformed operation — is a builtin error: undefined unless strict.
