# L086-hashes — crypto.md5, crypto.sha1, crypto.sha256 in plain JavaScript

Builtins `crypto.md5`, `crypto.sha1`, `crypto.sha256`, each `(string) => string`: the digest of the operand
string's UTF-8 bytes as a lowercase hex string, as OPA's `builtinCryptoMD5`/`SHA1`/`SHA256` answer. A string
operand never fails; a non-string operand is refused with `eval_type_error`
`<name>: operand 1 must be string but got <type>` (a literal wrong-type operand is refused earlier by the
catalogue compile check).

The three hashes are plain JavaScript with no dependency and no `node:crypto`: `src/builtins/hashes/md5.js`
(RFC 1321), `hashes/sha1.js` and `hashes/sha256.js` (FIPS 180-4), sharing the Merkle–Damgård padding in
`hashes/pad.js` (little-endian bit length for MD5, big-endian for SHA-1/256; the 64-bit length is written from
the byte count). All arithmetic is mod 2^32 via `| 0` and `>>>`.

Exports `digest(algorithm, bytes)` for L087-hmac: the raw digest `Uint8Array` under `"md5"`, `"sha1"` or
`"sha256"` (any other algorithm name throws).

Known limit: a lone surrogate in the operand string — which no value read by `core/json.js` holds — encodes as
U+FFFD before hashing.
