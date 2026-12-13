// L070-base64-hex: base64.encode, .decode, .is_valid, base64url.encode, .encode_no_pad, .decode, hex.encode,
// .decode. Its row is in DESIGN.md "Leaves".
//
// OPA's encodings (topdown/builtins.go over Go's encoding/base64 and encoding/hex): a string is its UTF-8 bytes.
// base64.encode is StdEncoding (padded, `+/`), base64url.encode URLEncoding (padded, `-_`), encode_no_pad
// RawURLEncoding. Decoding is Go's decoder letter for letter: `\r` and `\n` are skipped, the padded forms demand
// their padding in the last quantum and refuse anything after it, the raw form refuses `=` outright, and a refusal
// is eval_builtin_error `illegal base64 data at input byte <n>` with Go's CorruptInputError index (a byte offset in
// the operand's UTF-8, newlines counted). base64url.decode tries the padded form first and the raw form second, as
// OPA does, so both spellings decode and a doubly-bad input reports the raw attempt's index. base64.is_valid is
// whether the padded standard decoding succeeds (unpadded input of a length needing padding is false).
// hex.encode is lowercase; hex.decode is Go's: pairs of hex digits either case, an odd length is
// `encoding/hex: odd length hex string`, and a bad digit (checked before the length, as Go checks the last byte of
// an odd input too) is `encoding/hex: invalid byte: U+0067 'g'` in Go's %#U spelling of the offending byte.
//
// Decoded bytes become a string as Go reads them back: valid UTF-8 sequences are their code points and every
// invalid byte is one U+FFFD (Go's range over a string), so count() of a decoded string is OPA's rune count and
// the value stays a well-formed JS string (DESIGN.md "Values"). A wrong operand type is the operand type error.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const encoder = new TextEncoder();
const utf8Bytes = (s) => encoder.encode(s);

// The string of `bytes` read as Go reads a string: valid UTF-8 is its code points, each invalid byte one U+FFFD.
// The accepted ranges are utf8.DecodeRune's: no overlong forms, no surrogates, nothing past U+10FFFF, and a
// sequence cut short by the end is invalid byte by byte.
function stringOfBytes(bytes) {
  let out = '';
  let i = 0;
  const cont = (k, lo, hi) => i + k < bytes.length && bytes[i + k] >= lo && bytes[i + k] <= hi;
  while (i < bytes.length) {
    const b = bytes[i];
    let cp = -1;
    let size = 1;
    if (b < 0x80) {
      cp = b;
    } else if (b >= 0xc2 && b <= 0xdf && cont(1, 0x80, 0xbf)) {
      cp = ((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f);
      size = 2;
    } else if (b >= 0xe0 && b <= 0xef
      && cont(1, b === 0xe0 ? 0xa0 : 0x80, b === 0xed ? 0x9f : 0xbf) && cont(2, 0x80, 0xbf)) {
      cp = ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f);
      size = 3;
    } else if (b >= 0xf0 && b <= 0xf4
      && cont(1, b === 0xf0 ? 0x90 : 0x80, b === 0xf4 ? 0x8f : 0xbf) && cont(2, 0x80, 0xbf) && cont(3, 0x80, 0xbf)) {
      cp = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      size = 4;
    }
    out += cp < 0 ? '\ufffd' : String.fromCodePoint(cp);
    i += size;
  }
  return out;
}

const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function decodeMapOf(alphabet) {
  const map = new Uint8Array(256).fill(0xff);
  for (let i = 0; i < 64; i += 1) map[alphabet.charCodeAt(i)] = i;
  return map;
}
const STD_MAP = decodeMapOf(STD);
const URL_MAP = decodeMapOf(URL);

/** `bytes` in `alphabet`, with `=` padding to a whole quantum when `pad`. */
function encodeBase64(bytes, alphabet, pad) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)];
    if (i + 1 < bytes.length) out += alphabet[((b & 15) << 2) | (c >> 6)];
    else if (pad) out += '=';
    if (i + 2 < bytes.length) out += alphabet[c & 63];
    else if (pad) out += '=';
  }
  return out;
}

/**
 * Go's base64 decoder over the operand's bytes: the decoded bytes, or the CorruptInputError index of the refusal.
 * `padded` is StdEncoding/URLEncoding, raw is RawURLEncoding. Newlines are skipped wherever a digit is read, but
 * not inside or after the padding; a final raw quantum of one digit yields nothing, as Go's does.
 */
function decodeBase64(bytes, map, padded) {
  const olen = bytes.length;
  const out = [];
  let pos = 0;
  while (pos < olen) {
    const dbuf = [0, 0, 0, 0];
    let dlen = 4;
    for (let j = 0; j < 4;) {
      if (pos >= olen) {
        if (padded) return { error: olen - j };
        dlen = j;
        break;
      }
      const input = bytes[pos];
      pos += 1;
      if (padded && input === 0x3d && j >= 2 && olen - pos < 4) {
        if (olen - pos + j < 3) return { error: olen };
        for (let k = 0; k < 3 - j; k += 1) {
          if (pos < olen && bytes[pos] !== 0x3d) return { error: pos - k - 1 };
          pos += 1;
        }
        dlen = j;
        break;
      }
      const v = map[input];
      if (v !== 0xff) {
        dbuf[j] = v;
        j += 1;
        continue;
      }
      if (input === 0x0a || input === 0x0d) continue;
      return { error: pos - 1 };
    }
    if (dlen >= 2) out.push((dbuf[0] << 2) | (dbuf[1] >> 4));
    if (dlen >= 3) out.push(((dbuf[1] & 15) << 4) | (dbuf[2] >> 2));
    if (dlen >= 4) out.push(((dbuf[2] & 3) << 6) | dbuf[3]);
  }
  return { bytes: Uint8Array.from(out) };
}

const HEX = '0123456789abcdef';

function hexValue(b) {
  if (b >= 0x30 && b <= 0x39) return b - 0x30;
  if (b >= 0x61 && b <= 0x66) return b - 0x61 + 10;
  if (b >= 0x41 && b <= 0x46) return b - 0x41 + 10;
  return -1;
}

// A byte in Go's %#U spelling: `U+0067 'g'` for a printable byte (QuoteRune's quoting), `U+000A` otherwise.
function goByte(b) {
  const head = `U+${b.toString(16).toUpperCase().padStart(4, '0')}`;
  // strconv.IsPrint of the byte as a rune: ASCII printable, and Latin-1 from U+00A1 but for the soft hyphen.
  if (b < 0x20 || (b > 0x7e && (b < 0xa1 || b === 0xad))) return head;
  const ch = String.fromCharCode(b);
  return `${head} '${ch === "'" || ch === '\\' ? `\\${ch}` : ch}'`;
}

/** Go's hex decoder: the decoded bytes, or the error message of the refusal (without the builtin's name). */
function decodeHex(bytes) {
  const out = [];
  let j = 1;
  for (; j < bytes.length; j += 2) {
    const a = hexValue(bytes[j - 1]);
    const b = hexValue(bytes[j]);
    if (a < 0) return { error: `encoding/hex: invalid byte: ${goByte(bytes[j - 1])}` };
    if (b < 0) return { error: `encoding/hex: invalid byte: ${goByte(bytes[j])}` };
    out.push((a << 4) | b);
  }
  if (bytes.length % 2 === 1) {
    if (hexValue(bytes[j - 1]) < 0) return { error: `encoding/hex: invalid byte: ${goByte(bytes[j - 1])}` };
    return { error: 'encoding/hex: odd length hex string' };
  }
  return { bytes: Uint8Array.from(out) };
}

const stringOperand = (name, v) => operandOf(name, 1, v, 'string');

function decodeOrThrow(name, text, map, padded) {
  const r = decodeBase64(utf8Bytes(text), map, padded);
  if (r.error !== undefined) throw builtinError(name, `illegal base64 data at input byte ${r.error}`);
  return stringOfBytes(r.bytes);
}

defineBuiltin('base64.encode', {
  fn: ([v]) => encodeBase64(utf8Bytes(stringOperand('base64.encode', v)), STD, true),
});
defineBuiltin('base64.decode', {
  fn: ([v]) => decodeOrThrow('base64.decode', stringOperand('base64.decode', v), STD_MAP, true),
});
defineBuiltin('base64.is_valid', {
  fn: ([v]) => decodeBase64(utf8Bytes(stringOperand('base64.is_valid', v)), STD_MAP, true).error === undefined,
});
defineBuiltin('base64url.encode', {
  fn: ([v]) => encodeBase64(utf8Bytes(stringOperand('base64url.encode', v)), URL, true),
});
defineBuiltin('base64url.encode_no_pad', {
  fn: ([v]) => encodeBase64(utf8Bytes(stringOperand('base64url.encode_no_pad', v)), URL, false),
});
defineBuiltin('base64url.decode', {
  fn: ([v]) => {
    const text = stringOperand('base64url.decode', v);
    const bytes = utf8Bytes(text);
    const padded = decodeBase64(bytes, URL_MAP, true);
    if (padded.error === undefined) return stringOfBytes(padded.bytes);
    return decodeOrThrow('base64url.decode', text, URL_MAP, false);
  },
});
defineBuiltin('hex.encode', {
  fn: ([v]) => [...utf8Bytes(stringOperand('hex.encode', v))]
    .map((b) => HEX[b >> 4] + HEX[b & 15]).join(''),
});
defineBuiltin('hex.decode', {
  fn: ([v]) => {
    const r = decodeHex(utf8Bytes(stringOperand('hex.decode', v)));
    if (r.error !== undefined) throw builtinError('hex.decode', r.error);
    return stringOfBytes(r.bytes);
  },
});

// base64UrlDecode(text): the bytes of the base64url `text`, padded or not, or null.
export function base64UrlDecode(text) {
  if (typeof text !== 'string') return null;
  const bytes = utf8Bytes(text);
  const padded = decodeBase64(bytes, URL_MAP, true);
  if (padded.error === undefined) return padded.bytes;
  const raw = decodeBase64(bytes, URL_MAP, false);
  return raw.error === undefined ? raw.bytes : null;
}
