# L082-cidr — net.cidr_is_valid, net.cidr_contains, net.cidr_intersects

OPA v1.23.0's `topdown/net.go` over Go's `net.ParseCIDR`, `net.ParseIP` and `(*IPNet).Contains`,
quirks included. Dependency-free; only `src/builtins/cidr.js` (plus this doc and the test).

## Semantics

- **ParseCIDR** splits at the last `/`. The address is IPv6 when it holds a `:` and IPv4 otherwise;
  the mask is a dotted IPv4 mask when it holds a `.` and a decimal prefix length otherwise
  (leading zeros allowed, 0..128, no sign, no spaces). The network is the address masked — host
  bits may be set (`10.1.2.3/24` is the network `10.1.2.0/24`). A dotted mask need not be
  contiguous (`1.2.3.0/255.255.0.255` is valid; its `Mask.Size()` is `(0, 0)`).
- An address whose Go `To4()` is non-nil — a dotted quad, or `::ffff:a.b.c.d` in any spelling —
  is a 4-byte network: a decimal mask above 32 (`::ffff:1.2.3.0/120`, `1.2.3.0/33`) is refused,
  and a dotted mask beside a non-mapped IPv6 address (`2001:db8::/255.255.255.0`) is refused.
- **ParseIP** is a dotted quad (each part 0..255, no leading zeros) or IPv6 hex groups with at
  most one `::` (standing for at least one group) and an optional trailing dotted quad; no zone
  (`fe80::1%eth0` refused).
- **Contains** converts its argument with `To4()` first: an IPv4 network contains
  `::ffff:10.1.2.3`, `::/0` does not, and the two families never contain each other
  (`::/0` does not contain `1.2.3.4`, `0.0.0.0/0` does not contain `::/80`).
- `net.cidr_contains(cidr, x)`: when `x` holds a `/` it is a subnet — both masks' `Size()` bits
  must agree and the first prefix be no longer, then Contains of the subnet's network address.
  Otherwise `x` is a bare IP. `net.cidr_intersects(a, b)` is Contains either way round over the
  two network addresses (bare IPs refused). `net.cidr_is_valid(x)` is ParseCIDR succeeding.
- Failures are `eval_builtin_error` in Go's words: `invalid CIDR address: <text>` for a refused
  CIDR operand, `invalid IP address: <text>` for a refused bare-IP second operand of
  `cidr_contains`. Non-string operands are the usual `eval_type_error` via `core/operands.js`.

## Exports (for L083/L084/L085)

- `parseCIDR(text)` → `{addr, ip, mask, ones, bits}` or `null`. `addr` is the address as written
  (4 bytes dotted quad, 16 IPv6); `ip`/`mask` are the network address and mask as `Uint8Array`
  (4 bytes when `addr`'s To4 is non-nil, else 16); `ones`/`bits` are Go's `Mask.Size()`
  (`0, 0` for a non-contiguous dotted mask).
- `parseIP(text)` → `{bytes, to4}` or `null`. `bytes` as written (4 or 16); `to4` is Go's
  `To4()` of it (4 bytes or `null`).

## Verification

- `node --test test/*.js`: 32/32 pass (5 new L082 tests).
- Public examples: all 52 `L082-cidr` cases match expect; `tools/run.mjs --cases examples`
  (2,172 cases) goes 651 → 694 results with exactly the 52 L082 records changed — zero
  regressions.
