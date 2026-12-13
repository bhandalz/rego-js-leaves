// L071-urlquery: urlquery.encode, .decode, .encode_object, .decode_object (Go's net/url). Its row is in
// DESIGN.md "Leaves".
//
// OPA's urlquery builtins (topdown/urlquery.go) are thin wrappers over net/url: encode is url.QueryEscape,
// decode url.QueryUnescape, encode_object builds url.Values from an object (string values, or arrays/sets of
// strings, one pair per element) and answers Values.Encode(), and decode_object is url.ParseQuery turned into
// an object of string arrays. This module reproduces those four Go functions letter for letter: QueryEscape
// keeps [A-Za-z0-9-_.~], turns space into '+', and percent-escapes every other UTF-8 byte in uppercase hex;
// QueryUnescape turns '+' back into space and refuses a bad escape as `invalid URL escape "%xy"`; Encode sorts
// keys (Go string order, i.e. UTF-8 byte order) and joins QueryEscape(key)=QueryEscape(value) pairs with '&';
// ParseQuery splits on '&', refuses any pair containing ';' (`invalid semicolon separator in query`), skips
// empty pairs, and reads a pair without '=' as a key with an empty value. ParseQuery keeps the first error it
// meets and OPA returns it, so a bad query is an eval_builtin_error, never a partial object.
//
// Operand refusals are OPA's: a non-string operand is `operand 1 must be string but got <type>`; in
// encode_object a non-object is `operand 1 must be object but got <type>`, a non-string key or a value that is
// none of string/array/set is an element error against the object, and a non-string element of an array/set
// value is an element error against that array/set. OPA walks the object with Foreach (compare() key order)
// and records errors without stopping, so the last refusal met is the one reported; the walk below does the
// same. Decoded bytes that are not valid UTF-8 become one U+FFFD per byte, as Go's rune iteration reads them.

import { builtinError, operandElementError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray, isSet, isString, objectOf } from '../core/value.js';

const encoder = new TextEncoder();
const HEX = '0123456789ABCDEF';

/** Go's url.QueryEscape(s): unreserved bytes stand, space is '+', the rest %XX of the UTF-8 bytes. */
function queryEscape(s) {
  let out = '';
  for (const b of encoder.encode(s)) {
    if ((b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a) || (b >= 0x30 && b <= 0x39) ||
        b === 0x2d || b === 0x5f || b === 0x2e || b === 0x7e) {
      out += String.fromCharCode(b);
    } else if (b === 0x20) {
      out += '+';
    } else {
      out += '%' + HEX[b >> 4] + HEX[b & 0x0f];
    }
  }
  return out;
}

const hexVal = (c) => {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 0x30;
  if (c >= 'a' && c <= 'f') return c.charCodeAt(0) - 0x57;
  if (c >= 'A' && c <= 'F') return c.charCodeAt(0) - 0x37;
  return -1;
};

/**
 * Go's url.QueryUnescape(s) as bytes, or the EscapeError message `invalid URL escape "%xy"` (the '%' and the
 * up-to-two characters after it) when an escape is bad. '+' is a space.
 */
function queryUnescapeBytes(s) {
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '+') {
      bytes.push(0x20);
    } else if (c === '%') {
      const hi = i + 1 < s.length ? hexVal(s[i + 1]) : -1;
      const lo = i + 2 < s.length ? hexVal(s[i + 2]) : -1;
      if (hi < 0 || lo < 0) return { error: `invalid URL escape "${s.slice(i, i + 3)}"` };
      bytes.push(hi * 16 + lo);
      i += 2;
    } else {
      // A whole code point at a time, so an astral character encodes as itself, not as two surrogates.
      const cp = s.codePointAt(i);
      for (const b of encoder.encode(String.fromCodePoint(cp))) bytes.push(b);
      if (cp > 0xffff) i++;
    }
  }
  return { bytes };
}

/**
 * Bytes as a Go string read back: valid UTF-8 (Go's acceptance: no overlongs, no surrogates, nothing past
 * U+10FFFF) decodes to its code points; every other byte is one U+FFFD.
 */
function stringOfBytes(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
      i++;
      continue;
    }
    // Sequence length and the second byte's accepted range, Go's utf8 acceptance table.
    let len = 0;
    let lo = 0x80;
    let hi = 0xbf;
    if (b0 >= 0xc2 && b0 <= 0xdf) len = 2;
    else if (b0 === 0xe0) { len = 3; lo = 0xa0; }
    else if (b0 >= 0xe1 && b0 <= 0xec) len = 3;
    else if (b0 === 0xed) { len = 3; hi = 0x9f; }
    else if (b0 >= 0xee && b0 <= 0xef) len = 3;
    else if (b0 === 0xf0) { len = 4; lo = 0x90; }
    else if (b0 >= 0xf1 && b0 <= 0xf3) len = 4;
    else if (b0 === 0xf4) { len = 4; hi = 0x8f; }
    let cp = -1;
    if (len > 0 && i + len <= bytes.length && bytes[i + 1] >= lo && bytes[i + 1] <= hi) {
      cp = b0 & (0x7f >> len);
      for (let j = 1; j < len; j++) {
        const bj = bytes[i + j];
        if (bj < 0x80 || bj > 0xbf) { cp = -1; break; }
        cp = cp * 64 + (bj & 0x3f);
      }
    }
    if (cp < 0) {
      out += '�';
      i++;
    } else {
      out += String.fromCodePoint(cp);
      i += len;
    }
  }
  return out;
}

/** Go string order (UTF-8 byte order) of two strings: by code point, shorter first on a common prefix. */
function compareGoStrings(a, b) {
  const ai = a[Symbol.iterator]();
  const bi = b[Symbol.iterator]();
  for (;;) {
    const an = ai.next();
    const bn = bi.next();
    if (an.done || bn.done) return an.done === bn.done ? 0 : an.done ? -1 : 1;
    const d = an.value.codePointAt(0) - bn.value.codePointAt(0);
    if (d !== 0) return d;
  }
}

/** url.Values.Encode(): keys sorted, QueryEscape(key)=QueryEscape(value) per value, joined with '&'. */
function encodeValues(values) {
  const parts = [];
  for (const key of [...values.keys()].sort(compareGoStrings)) {
    const k = queryEscape(key);
    for (const v of values.get(key)) parts.push(`${k}=${queryEscape(v)}`);
  }
  return parts.join('&');
}

/**
 * Go's url.ParseQuery(query): a Map of key to its values in encounter order, or the first error met
 * (`invalid semicolon separator in query`, or an EscapeError message) — OPA returns that error whole.
 */
function parseQuery(query) {
  const values = new Map();
  let error = null;
  let rest = query;
  while (rest !== '') {
    let pair;
    const amp = rest.indexOf('&');
    if (amp < 0) {
      pair = rest;
      rest = '';
    } else {
      pair = rest.slice(0, amp);
      rest = rest.slice(amp + 1);
    }
    if (pair.includes(';')) {
      if (error === null) error = 'invalid semicolon separator in query';
      continue;
    }
    if (pair === '') continue;
    const eq = pair.indexOf('=');
    const rawKey = eq < 0 ? pair : pair.slice(0, eq);
    const rawValue = eq < 0 ? '' : pair.slice(eq + 1);
    const key = queryUnescapeBytes(rawKey);
    if (key.error) {
      if (error === null) error = key.error;
      continue;
    }
    const value = queryUnescapeBytes(rawValue);
    if (value.error) {
      if (error === null) error = value.error;
      continue;
    }
    const k = stringOfBytes(key.bytes);
    if (!values.has(k)) values.set(k, []);
    values.get(k).push(stringOfBytes(value.bytes));
  }
  return error === null ? { values } : { error };
}

defineBuiltin('urlquery.encode', {
  fn: ([s]) => queryEscape(operandOf('urlquery.encode', 1, s, 'string')),
});

defineBuiltin('urlquery.decode', {
  fn: ([s]) => {
    operandOf('urlquery.decode', 1, s, 'string');
    const decoded = queryUnescapeBytes(s);
    if (decoded.error) throw builtinError('urlquery.decode', decoded.error);
    return stringOfBytes(decoded.bytes);
  },
});

defineBuiltin('urlquery.encode_object', {
  fn: ([obj]) => {
    operandOf('urlquery.encode_object', 1, obj, 'object');
    const values = new Map();
    let error = null;
    const add = (key, v) => {
      if (!values.has(key)) values.set(key, []);
      values.get(key).push(v);
    };
    for (const [key, value] of obj.entries()) {
      if (!isString(key)) {
        error = operandElementError('urlquery.encode_object', 1, obj, key, 'string');
        continue;
      }
      if (isString(value)) {
        add(key, value);
      } else if (isArray(value) || isSet(value)) {
        for (const elem of isArray(value) ? value : value.values()) {
          if (!isString(elem)) {
            error = operandElementError('urlquery.encode_object', 1, value, elem, 'string');
            continue;
          }
          add(key, elem);
        }
      } else {
        error = operandElementError('urlquery.encode_object', 1, obj, value, 'string', 'array', 'set');
      }
    }
    if (error !== null) throw error;
    return encodeValues(values);
  },
});

defineBuiltin('urlquery.decode_object', {
  fn: ([s]) => {
    operandOf('urlquery.decode_object', 1, s, 'string');
    const parsed = parseQuery(s);
    if (parsed.error) throw builtinError('urlquery.decode_object', parsed.error);
    return objectOf([...parsed.values].map(([k, vs]) => [k, arrayOf(vs)]));
  },
});
