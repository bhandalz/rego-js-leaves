// Go's encoding/json scanner, as far as its error messages go: validateJSON(text) returns null when `text` is one
// JSON value (whitespace around it allowed), else the message of Go's SyntaxError for it, letter for letter:
// "unexpected end of JSON input", "invalid character 'x' looking for beginning of value", and kin. The value itself
// is core/json.js's parseJSON; this file only decides validity and words the refusal, as OPA's json.unmarshal
// reports Go's decoder error and json.is_valid is Go's json.Valid.

const MAX_DEPTH = 10000;

// Go's quoteChar: the byte c as a quoted character in an error message.
function quoteChar(ch) {
  if (ch === "'") return `'\\''`;
  if (ch === '"') return `'"'`;
  const code = ch.codePointAt(0);
  if (code >= 0x20 && code < 0x7f) return `'${ch}'`;
  if (code > 0x7f) {
    // Go's scanner reads bytes: the first UTF-8 byte of the character, read as a Latin-1 rune.
    const byte = new TextEncoder().encode(ch)[0];
    if (byte >= 0xa1 && byte !== 0xad) return `'${String.fromCharCode(byte)}'`;
    return `'\\u00${byte.toString(16).padStart(2, '0')}'`;
  }
  const named = { 0x07: '\\a', 0x08: '\\b', 0x0c: '\\f', 0x0a: '\\n', 0x0d: '\\r', 0x09: '\\t', 0x0b: '\\v' }[code];
  if (named !== undefined) return `'${named}'`;
  if (code < 0x20) return `'\\x${code.toString(16).padStart(2, '0')}'`;
  return `'\\u00${code.toString(16).padStart(2, '0')}'`;
}

class Scanner {
  constructor(text) {
    this.text = text;
    this.i = 0;
    this.depth = 0;
  }

  // The Go message for the character at the cursor (or the end of the text) in `context`.
  error(context) {
    if (this.i >= this.text.length) return 'unexpected end of JSON input';
    return `invalid character ${quoteChar(this.text[this.i])} ${context}`;
  }

  skip() {
    while (this.i < this.text.length && ' \t\n\r'.includes(this.text[this.i])) this.i++;
  }

  peek() {
    return this.text[this.i];
  }
}

// Each scan* returns null on success (cursor past the token) or the Go message.

function scanString(s) {
  s.i++; // opening quote
  for (;;) {
    if (s.i >= s.text.length) return 'unexpected end of JSON input';
    const ch = s.text[s.i];
    if (ch === '"') {
      s.i++;
      return null;
    }
    if (ch === '\\') {
      s.i++;
      if (s.i >= s.text.length) return 'unexpected end of JSON input';
      const esc = s.text[s.i];
      if ('"\\/bfnrt'.includes(esc)) {
        s.i++;
        continue;
      }
      if (esc !== 'u') return s.error('in string escape code');
      for (let k = 1; k <= 4; k++) {
        const at = s.i + k;
        if (at >= s.text.length) return 'unexpected end of JSON input';
        if (!/[0-9a-fA-F]/.test(s.text[at])) {
          s.i = at;
          return s.error('in \\u hexadecimal character escape');
        }
      }
      s.i += 5;
      continue;
    }
    if (ch.codePointAt(0) < 0x20) return s.error('in string literal');
    s.i += ch.codePointAt(0) > 0xffff ? 2 : 1;
  }
}

function scanLiteral(s, word) {
  for (let k = 0; k < word.length; k++) {
    if (s.i + k >= s.text.length) return 'unexpected end of JSON input';
    if (s.text[s.i + k] !== word[k]) {
      s.i += k;
      return s.error(`in literal ${word} (expecting '${word[k]}')`);
    }
  }
  s.i += word.length;
  return null;
}

function scanNumber(s) {
  if (s.peek() === '-') s.i++;
  if (s.i >= s.text.length) return 'unexpected end of JSON input';
  if (!/[0-9]/.test(s.peek())) return s.error('in numeric literal');
  if (s.peek() === '0') s.i++;
  else while (/[0-9]/.test(s.peek() ?? '')) s.i++;
  if (s.peek() === '.') {
    s.i++;
    if (s.i >= s.text.length) return 'unexpected end of JSON input';
    if (!/[0-9]/.test(s.peek())) return s.error('after decimal point in numeric literal');
    while (/[0-9]/.test(s.peek() ?? '')) s.i++;
  }
  if (s.peek() === 'e' || s.peek() === 'E') {
    s.i++;
    if (s.peek() === '+' || s.peek() === '-') s.i++;
    if (s.i >= s.text.length) return 'unexpected end of JSON input';
    if (!/[0-9]/.test(s.peek())) return s.error('in exponent of numeric literal');
    while (/[0-9]/.test(s.peek() ?? '')) s.i++;
  }
  return null;
}


// The container walk is iterative: Go allows nesting 10000 deep, past a recursive scanner's stack. A frame is
// {kind: 'array'|'object', fresh: whether no element/pair has been read yet}; `want` is what comes next:
// 'value', 'key' (an object key string), 'colon', or 'after' (a comma or the frame's closing bracket).
function scanDocument(s) {
  const stack = [];
  let want = 'value';
  for (;;) {
    s.skip();
    const top = stack[stack.length - 1];
    if (want === 'key') {
      if (top.fresh && s.peek() === '}') {
        s.i++;
        stack.pop();
        want = 'after';
        continue;
      }
      if (s.peek() !== '"') return s.error('looking for beginning of object key string');
      const bad = scanString(s);
      if (bad !== null) return bad;
      want = 'colon';
      continue;
    }
    if (want === 'colon') {
      if (s.peek() !== ':') return s.error('after object key');
      s.i++;
      want = 'value';
      continue;
    }
    if (want === 'after') {
      if (stack.length === 0) {
        return s.i < s.text.length ? s.error('after top-level value') : null;
      }
      if (s.peek() === ',') {
        s.i++;
        top.fresh = false;
        want = top.kind === 'object' ? 'key' : 'value';
        continue;
      }
      if (s.peek() === (top.kind === 'object' ? '}' : ']')) {
        s.i++;
        stack.pop();
        continue;
      }
      return s.error(top.kind === 'object' ? 'after object key:value pair' : 'after array element');
    }
    // want === 'value'
    if (s.i >= s.text.length) return 'unexpected end of JSON input';
    const ch = s.peek();
    if (ch === '{' || ch === '[') {
      if (stack.length >= MAX_DEPTH) return 'exceeded max nesting depth';
      s.i++;
      if (ch === '[') {
        s.skip();
        if (s.peek() === ']') {
          s.i++;
          want = 'after';
          continue;
        }
        stack.push({ kind: 'array', fresh: true });
      } else {
        stack.push({ kind: 'object', fresh: true });
        want = 'key';
      }
      continue;
    }
    let bad = null;
    if (ch === '"') bad = scanString(s);
    else if (ch === 't') bad = scanLiteral(s, 'true');
    else if (ch === 'f') bad = scanLiteral(s, 'false');
    else if (ch === 'n') bad = scanLiteral(s, 'null');
    else if (ch === '-' || /[0-9]/.test(ch)) bad = scanNumber(s);
    else return s.error('looking for beginning of value');
    if (bad !== null) return bad;
    want = 'after';
  }
}

/** Null when `text` is one JSON value, else Go's SyntaxError message for it. */
export function validateJSON(text) {
  return scanDocument(new Scanner(text));
}
