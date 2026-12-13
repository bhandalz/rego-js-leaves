// YAML scalars for METADATA blocks (L095-annotations): plain, single- and double-quoted forms, and trailing
// comment stripping.

/** A malformed YAML document: the 1-based line inside the block and go-yaml's words for it. */
export class YamlError extends Error {
  constructor(line, message) {
    super(message);
    this.line = line;
  }
}

export const fail = (line, message) => {
  throw new YamlError(line, message);
};

export function stripComment(s) {
  // A plain scalar's trailing comment: a # preceded by whitespace, outside quotes/flow.
  let depth = 0;
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote && s[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === '#' && depth === 0 && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s;
}

export function parseDoubleQuoted(s, line) {
  let out = '';
  let i = 1;
  for (;;) {
    if (i >= s.length) fail(line, 'found unexpected end of stream');
    const c = s[i];
    if (c === '"') return { value: out, rest: s.slice(i + 1) };
    if (c === '\\') {
      const e = s[++i];
      const simple = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\x0b', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0' };
      if (e in simple) out += simple[e];
      else if (e === 'x' || e === 'u' || e === 'U') {
        const n = e === 'x' ? 2 : e === 'u' ? 4 : 8;
        const hex = s.slice(i + 1, i + 1 + n);
        if (!new RegExp(`^[0-9a-fA-F]{${n}}$`).test(hex)) fail(line, 'did not find URI escaped octet');
        out += String.fromCodePoint(parseInt(hex, 16));
        i += n;
      } else fail(line, `found unknown escape character`);
      i++;
    } else {
      out += c;
      i++;
    }
  }
}

export function parseSingleQuoted(s, line) {
  let out = '';
  let i = 1;
  for (;;) {
    if (i >= s.length) fail(line, 'found unexpected end of stream');
    if (s[i] === "'") {
      if (s[i + 1] === "'") {
        out += "'";
        i += 2;
      } else return { value: out, rest: s.slice(i + 1) };
    } else out += s[i++];
  }
}

const PLAIN_NULLS = new Set(['~', 'null', 'Null', 'NULL', '']);
const PLAIN_BOOLS = { true: true, True: true, TRUE: true, false: false, False: false, FALSE: false };

export function plainScalar(s) {
  if (PLAIN_NULLS.has(s)) return null;
  if (s in PLAIN_BOOLS) return PLAIN_BOOLS[s];
  if (/^[-+]?(\d[\d_]*)$/.test(s)) return Number(s.replace(/_/g, ''));
  if (/^0x[0-9a-fA-F_]+$/.test(s)) return parseInt(s.replace(/_/g, ''), 16);
  if (/^0o[0-7_]+$/.test(s)) return parseInt(s.slice(2).replace(/_/g, ''), 8);
  if (/^[-+]?(\.\d+|\d[\d_]*(\.\d*)?)([eE][-+]?\d+)?$/.test(s) && /[.eE]/.test(s)) return Number(s.replace(/_/g, ''));
  if (/^[-+]?\.(inf|Inf|INF)$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
  if (/^\.(nan|NaN|NAN)$/.test(s)) return NaN;
  return s;
}

