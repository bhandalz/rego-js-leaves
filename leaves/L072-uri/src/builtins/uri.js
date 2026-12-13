// L072-uri: uri.parse, uri.is_valid (Go's net/url). Its row is in DESIGN.md "Leaves".
//
// OPA's uri.parse is url.Parse plus a projection: the object holds scheme, hostname, port, path, raw_path,
// raw_query and fragment, each only when non-empty (raw_path is the URL's RawPath, or its Path when Go left
// RawPath empty because the path was already in default escaped form; that is why "/a%21b" reports raw_path
// "/a!b" while "/path%2Fwith%2Fslashes" keeps its escapes). Opaque parts and userinfo are parsed and validated
// but not reported. A parse failure is eval_builtin_error `uri.parse: parse "<url>": <Go's message>`.
// uri.is_valid is false for the empty string and otherwise reports whether url.Parse succeeds; it never throws
// for a string operand. Both operands must be strings (the catalogue declares string), refused in OPA's words.
//
// The parser below follows Go's net/url letter for letter where it decides an answer: scheme extraction and
// lower-casing, query and fragment splitting, opaque rootless paths, the first-segment colon refusal, authority
// parsing (host before userinfo, so a bad host is reported first), validUserinfo, parseHost with its bracket,
// port and %-escape rules (an escaped ASCII byte in a host is refused, "%25" in an IPv6 zone is not), setPath's
// RawPath rule, and splitHostPort for hostname/port. Percent-decoding yields Go's byte string, rendered here as
// UTF-8 with one U+FFFD per invalid byte, as OPA's JSON rendering does.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { objectOf } from '../core/value.js';

const encoder = new TextEncoder();
const isDigit = (c) => c >= '0' && c <= '9';
const isAlpha = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const isHex = (c) => isDigit(c) || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
const unhex = (c) => (isDigit(c) ? c.charCodeAt(0) - 48 : (c.toLowerCase().charCodeAt(0) - 87));

/** Go's strconv.Quote: a double-quoted Go string literal. */
function goQuote(s) {
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (cp < 0x20 || cp === 0x7f) out += '\\x' + cp.toString(16).padStart(2, '0');
    else if (cp === 0x20 || /^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u.test(ch)) out += ch;
    else if (cp < 0x10000) out += '\\u' + cp.toString(16).padStart(4, '0');
    else out += '\\U' + cp.toString(16).padStart(8, '0');
  }
  return out + '"';
}

/** Go's byte string as a JS string: UTF-8 decoded, one U+FFFD per invalid byte (Go's rune iteration). */
function goString(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i++; continue; }
    let size = 0;
    let cp = 0;
    if (b >= 0xc2 && b <= 0xdf) { size = 2; cp = b & 0x1f; }
    else if (b >= 0xe0 && b <= 0xef) { size = 3; cp = b & 0x0f; }
    else if (b >= 0xf0 && b <= 0xf4) { size = 4; cp = b & 0x07; }
    let ok = size > 0 && i + size <= bytes.length;
    if (ok) {
      for (let j = 1; j < size; j++) {
        const c = bytes[i + j];
        if (c < 0x80 || c > 0xbf) { ok = false; break; }
        cp = (cp << 6) | (c & 0x3f);
      }
    }
    if (ok && ((size === 3 && cp < 0x800) || (size === 4 && (cp < 0x10000 || cp > 0x10ffff)) ||
        (cp >= 0xd800 && cp <= 0xdfff))) ok = false;
    if (!ok) { out += '\uFFFD'; i++; continue; }
    out += String.fromCodePoint(cp);
    i += size;
  }
  return out;
}

class EscapeError extends Error {
  constructor(text) { super(`invalid URL escape ${goQuote(text)}`); }
}

/** Whether Go's shouldEscape refuses byte v unescaped in a host (encodeHost). */
function shouldEscapeHost(v) {
  const c = String.fromCharCode(v);
  if (isAlpha(c) || isDigit(c)) return false;
  return !"-_.~!$&'()*+,;=:[]<>\"".includes(c);
}

/**
 * Go's unescape(s, mode): percent-decoding to a byte string. Mode 'host' refuses an escaped ASCII byte
 * (except "%25"); mode 'zone' refuses escapes of bytes that may not stand in a zone identifier.
 */
function unescape(s, mode) {
  if (!s.includes('%')) return s;
  const bytes = [];
  let run = '';
  const flush = () => { if (run) { bytes.push(...encoder.encode(run)); run = ''; } };
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '%') { run += s[i]; continue; }
    if (i + 2 >= s.length || !isHex(s[i + 1]) || !isHex(s[i + 2])) {
      throw new EscapeError(s.slice(i, Math.min(i + 3, s.length)));
    }
    const esc = s.slice(i, i + 3);
    const v = (unhex(s[i + 1]) << 4) | unhex(s[i + 2]);
    if (mode === 'host' && unhex(s[i + 1]) < 8 && esc !== '%25') throw new EscapeError(esc);
    if (mode === 'zone' && esc !== '%25' && v !== 0x20 && shouldEscapeHost(v)) throw new EscapeError(esc);
    flush();
    bytes.push(v);
    i += 2;
  }
  flush();
  return goString(bytes);
}

/** Go's escape(path, encodePath): the default escaped form setPath compares the raw path against. */
function escapePath(path) {
  let out = '';
  for (const v of encoder.encode(path)) {
    const c = String.fromCharCode(v);
    if (isAlpha(c) || isDigit(c) || '-_.~$&+,/:;=@'.includes(c)) out += c;
    else out += '%' + v.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

/** Go's validOptionalPort: empty, or a colon followed by ASCII digits only (possibly none). */
function validOptionalPort(port) {
  if (port === '') return true;
  if (port[0] !== ':') return false;
  for (let i = 1; i < port.length; i++) if (!isDigit(port[i])) return false;
  return true;
}

/** Go's parseHost: bracketed IP-literal, optional port and host %-escapes, in that order. */
function parseHost(host) {
  if (host.startsWith('[')) {
    const i = host.lastIndexOf(']');
    if (i < 0) throw new Error("missing ']' in host");
    const colonPort = host.slice(i + 1);
    if (!validOptionalPort(colonPort)) throw new Error(`invalid port ${goQuote(colonPort)} after host`);
    const zone = host.slice(0, i).indexOf('%25');
    if (zone >= 0) {
      return unescape(host.slice(0, zone), 'host') + unescape(host.slice(zone, i), 'zone') +
        unescape(host.slice(i), 'host');
    }
  } else {
    const i = host.lastIndexOf(':');
    if (i !== -1) {
      const colonPort = host.slice(i);
      if (!validOptionalPort(colonPort)) throw new Error(`invalid port ${goQuote(colonPort)} after host`);
    }
  }
  return unescape(host, 'host');
}

/** Go's validUserinfo: unreserved, sub-delims, ':' and '%' only, byte by byte. */
function validUserinfo(s) {
  for (const ch of s) {
    if (isAlpha(ch) || isDigit(ch)) continue;
    if (!"-_.~!$&'()*+,;=:%".includes(ch)) return false;
  }
  return true;
}

/** Go's parseAuthority: the host is parsed (and refused) before the userinfo is checked. */
function parseAuthority(authority) {
  const i = authority.lastIndexOf('@');
  const host = parseHost(i < 0 ? authority : authority.slice(i + 1));
  if (i < 0) return host;
  const userinfo = authority.slice(0, i);
  if (!validUserinfo(userinfo)) throw new Error('net/url: invalid userinfo');
  const colon = userinfo.indexOf(':');
  if (colon < 0) unescape(userinfo, 'user');
  else {
    unescape(userinfo.slice(0, colon), 'user');
    unescape(userinfo.slice(colon + 1), 'user');
  }
  return host;
}

/** Go's getScheme: [scheme, rest], scheme '' when there is none; a leading ':' is refused. */
function getScheme(raw) {
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (isAlpha(c)) continue;
    if (isDigit(c) || c === '+' || c === '-' || c === '.') {
      if (i === 0) return ['', raw];
      continue;
    }
    if (c === ':') {
      if (i === 0) throw new Error('missing protocol scheme');
      return [raw.slice(0, i).toLowerCase(), raw.slice(i + 1)];
    }
    return ['', raw];
  }
  return ['', raw];
}

/** Go's splitHostPort, as URL.Hostname and URL.Port read it. */
function splitHostPort(host) {
  let port = '';
  const colon = host.lastIndexOf(':');
  if (colon !== -1 && validOptionalPort(host.slice(colon))) {
    port = host.slice(colon + 1);
    host = host.slice(0, colon);
  }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  return [host, port];
}

/**
 * Go's url.Parse. Returns the components OPA reports from; throws an Error whose message is Go's
 * `parse "<raw>": <why>`.
 */
function parseURL(raw) {
  try {
    for (const ch of raw) {
      const cp = ch.codePointAt(0);
      if (cp < 0x20 || cp === 0x7f) throw new Error('net/url: invalid control character in URL');
    }
    let rest = raw;
    let frag;
    const hash = rest.indexOf('#');
    if (hash >= 0) { frag = rest.slice(hash + 1); rest = rest.slice(0, hash); }

    const [scheme, afterScheme] = getScheme(rest);
    rest = afterScheme;

    let rawQuery = '';
    const q = rest.indexOf('?');
    if (q >= 0) { rawQuery = rest.slice(q + 1); rest = rest.slice(0, q); }

    let host = '';
    let path = '';
    let rawPath = '';
    if (!rest.startsWith('/')) {
      if (scheme !== '') {
        // A rootless path with a scheme is opaque: parsed, never reported, and no path is set.
        rest = null;
      } else {
        const segment = rest.split('/')[0];
        if (segment.includes(':')) {
          throw new Error(`first path segment in URL cannot contain colon ${goQuote(segment)}`);
        }
      }
    }
    if (rest !== null) {
      if ((scheme !== '' || !rest.startsWith('///')) && rest.startsWith('//')) {
        const slash = rest.indexOf('/', 2);
        const authority = slash < 0 ? rest.slice(2) : rest.slice(2, slash);
        host = parseAuthority(authority);
        rest = slash < 0 ? '' : rest.slice(slash);
      }
      path = unescape(rest, 'path');
      rawPath = escapePath(path) === rest ? '' : rest;
    }

    const fragment = frag ? unescape(frag, 'fragment') : '';
    const [hostname, port] = splitHostPort(host);
    return { scheme, hostname, port, path, rawPath, rawQuery, fragment };
  } catch (err) {
    throw new Error(`parse ${goQuote(raw)}: ${err.message}`);
  }
}

defineBuiltin('uri.parse', {
  fn: ([operand]) => {
    const text = operandOf('uri.parse', 1, operand, 'string');
    let u;
    try {
      u = parseURL(text);
    } catch (err) {
      throw builtinError('uri.parse', err.message);
    }
    const pairs = [];
    const put = (key, value) => { if (value !== '') pairs.push([key, value]); };
    put('scheme', u.scheme);
    put('hostname', u.hostname);
    put('port', u.port);
    put('path', u.path);
    if (u.path !== '') put('raw_path', u.rawPath === '' ? u.path : u.rawPath);
    put('raw_query', u.rawQuery);
    put('fragment', u.fragment);
    return objectOf(pairs);
  },
});

defineBuiltin('uri.is_valid', {
  fn: ([operand]) => {
    const text = operandOf('uri.is_valid', 1, operand, 'string');
    if (text === '') return false;
    try {
      parseURL(text);
      return true;
    } catch {
      return false;
    }
  },
});
