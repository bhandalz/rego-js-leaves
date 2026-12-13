# L067-json-unmarshal

`json.unmarshal`, `json.is_valid`, and the export `unmarshal(name, text)`.

The value is core `parseJSON`'s exact reading (Go's `encoding/json` with `UseNumber`): numbers keep their text
(`1e400`, a 40-digit integer), a repeated object key's last value stands, and a lone surrogate escape reads as
U+FFFD. A bad text is an `eval_builtin_error` carrying Go's `SyntaxError` message letter for letter
(`json.unmarshal: invalid character 'x' looking for beginning of value`, `unexpected end of JSON input`, the
string-escape, literal, numeric-literal and after-element contexts), produced by an iterative scanner in
`json-unmarshal/go-json.js` that also enforces Go's 10000 nesting depth. A number whose exponent magnitude (or
digit count) exceeds the supported range — `1e40000`, `1e2147483648` — is a builtin error (`exponent too
large`), so undefined unless strict. `json.is_valid` is Go's `json.Valid`: false for a bad text and for a
non-string operand alike, never an error; a syntactically valid text with a huge exponent is valid.
