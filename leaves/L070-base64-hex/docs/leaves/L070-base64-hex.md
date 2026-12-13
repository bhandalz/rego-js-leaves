# L070-base64-hex

`base64.encode`, `base64.decode`, `base64.is_valid`, `base64url.encode`, `base64url.encode_no_pad`,
`base64url.decode`, `hex.encode`, `hex.decode`, OPA v1.23.0 semantics over Go's encoding/base64 and
encoding/hex. A string is its UTF-8 bytes. Exports `base64UrlDecode(text)`: the bytes (a Uint8Array) of a
base64url text, padded or not, or null.

- `base64.encode` is StdEncoding (padded, `+/`); `base64url.encode` URLEncoding (padded, `-_`);
  `base64url.encode_no_pad` RawURLEncoding.
- Decoding is Go's decoder letter for letter: `\r` and `\n` are skipped where a digit is read, the padded
  forms demand their padding in the last quantum and refuse anything after it (a trailing newline after
  `==` refuses), the raw form refuses `=` outright, and a final raw quantum of one digit yields nothing.
  A refusal is `eval_builtin_error`: `<name>: illegal base64 data at input byte <n>`, Go's
  CorruptInputError index — a byte offset in the operand's UTF-8, newlines counted; missing padding
  reports the last quantum's start, insufficient padding the input's length.
- `base64url.decode` tries the padded form first and the raw form second, as OPA does: both spellings
  decode, and an input both refuse reports the raw attempt's index.
- `base64.is_valid` is whether the padded standard decoding succeeds: unpadded input of a length needing
  padding (`"abc"`, `"aGVsbG8"`) is false; the empty string is true.
- `hex.encode` is lowercase. `hex.decode` takes pairs of hex digits in either case; an odd length is
  `hex.decode: encoding/hex: odd length hex string`, and a bad digit — checked before the length, as Go
  checks the last byte of an odd input too — is `hex.decode: encoding/hex: invalid byte: U+0067 'g'`, the
  offending byte in Go's %#U spelling.
- Decoded bytes become a string as Go reads them back: valid UTF-8 sequences are their code points and
  every invalid byte is one U+FFFD, so `count(hex.decode("e284"))` is 2, OPA's rune count.
- A wrong operand type is the operand type error (`<name>: operand 1 must be string but got <type>`),
  `base64.is_valid` included.
