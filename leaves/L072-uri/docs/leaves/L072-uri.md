# L072-uri — uri.parse, uri.is_valid

Go's `net/url` parsing, projected the way OPA projects it. `uri.parse(x)` returns an object with
`scheme`, `hostname`, `port`, `path`, `raw_path`, `raw_query` and `fragment`, each present only when
non-empty; the opaque part and userinfo are parsed and validated but not reported. `raw_path` is the
URL's `RawPath`, or its `Path` when Go left `RawPath` empty because the path already stood in default
escaped form — so `/a%21b` reports `raw_path: "/a!b"` while `/path%2Fwith%2Fslashes` keeps its escapes.
A failure is `eval_builtin_error: uri.parse: parse "<url>": <Go's message>` (invalid URL escape,
invalid userinfo, invalid port after host, missing ']' in host, missing protocol scheme, first path
segment colon, invalid control character). `uri.is_valid(x)` is false for the empty string and
otherwise whether `url.Parse` succeeds. Both operands must be strings.

The parser follows Go where it decides an answer: scheme extraction and lower-casing, fragment then
query splitting, opaque rootless paths, authority parsing with the host refused before the userinfo,
`validUserinfo`, `parseHost` (brackets, optional port of ASCII digits, an escaped ASCII byte in a host
refused except `%25` in an IPv6 zone), `setPath`'s RawPath rule and `splitHostPort`. Percent-decoding
yields Go's byte string, rendered as UTF-8 with one U+FFFD per invalid byte.

Known limits: none known within the leaf's scope; `uri.is_valid` of a relative reference follows
`url.Parse` (only the empty string is special-cased), matching every public example.
