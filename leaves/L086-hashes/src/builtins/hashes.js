// L086-hashes: crypto.md5, crypto.sha1, crypto.sha256 in plain JavaScript. Its row is in DESIGN.md "Leaves".
//
// OPA's three hash builtins (topdown/builtins.go: builtinCryptoMD5, builtinCryptoSHA1, builtinCryptoSHA256) hash
// the operand string's bytes and answer the digest as a lowercase hex string; they never fail on a string. The
// catalogue declares `(string) => string`, so a non-string operand is refused in OPA's words through
// core/operands.js. The hashes themselves are plain JavaScript (hashes/md5.js, hashes/sha1.js, hashes/sha256.js):
// no node:crypto, no dependency. A string is hashed as its UTF-8 bytes; a lone surrogate, which no value read by
// core/json.js holds, encodes as U+FFFD, the replacement Go's own UTF-8 handling writes for an unpaired surrogate.
//
// `digest(algorithm, bytes)` is exported for L087-hmac: the raw digest bytes under "md5", "sha1" or "sha256".

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { md5 } from './hashes/md5.js';
import { sha1 } from './hashes/sha1.js';
import { sha256 } from './hashes/sha256.js';

const ALGORITHMS = { md5, sha1, sha256 };

/** digest(algorithm, bytes): the digest (a Uint8Array) of `bytes` under md5, sha1 or sha256. */
export function digest(algorithm, bytes) {
  const hash = ALGORITHMS[algorithm];
  if (hash === undefined) throw new Error(`digest: unknown algorithm ${algorithm}`);
  return hash(bytes);
}

/** The UTF-8 bytes of `s`; a lone surrogate encodes as U+FFFD. */
function utf8Bytes(s) {
  const bytes = [];
  for (let i = 0; i < s.length; i += 1) {
    let cp = s.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      } else {
        cp = 0xfffd;
      }
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
      cp = 0xfffd;
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

const HEX = '0123456789abcdef';
function hexOf(bytes) {
  let out = '';
  for (const byte of bytes) out += HEX[byte >> 4] + HEX[byte & 0x0f];
  return out;
}

for (const [name, algorithm] of [
  ['crypto.md5', 'md5'],
  ['crypto.sha1', 'sha1'],
  ['crypto.sha256', 'sha256'],
]) {
  defineBuiltin(name, {
    fn: ([value]) => hexOf(digest(algorithm, utf8Bytes(operandOf(name, 1, value, 'string')))),
  });
}
