// The `$` lexeme (DESIGN.md "Tokens"): `$"…{expr}…"` and the raw, multi-line $`…{expr}…`. The token's
// value is the template's parts: decoded text as strings, each template expression as {expr} holding its
// source text for the parse function to read as a term. `\{` is a literal `{` in both forms; the quoted
// form otherwise takes a JSON string's escapes, the raw form takes every other character as written.

const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const HEX4 = /^[0-9a-fA-F]{4}$/;

// One escape after a backslash in the quoted form, as scanString reads it, plus \{.
function readEscape(s) {
  if (s.eof()) s.fail('unterminated template string');
  const ch = s.advance();
  if (ch === '{') return '{';
  if (ESCAPES[ch] !== undefined) return ESCAPES[ch];
  if (ch !== 'u') s.fail(`invalid escape \\${ch}`);
  const hex = s.source.slice(s.pos, s.pos + 4);
  if (!HEX4.test(hex)) s.fail('invalid \\u escape');
  for (let i = 0; i < 4; i++) s.advance();
  return String.fromCharCode(parseInt(hex, 16));
}

// Skips a quoted string inside a template expression, so a brace in it does not count.
function skipString(s) {
  s.advance(); // opening "
  while (!s.eof()) {
    const ch = s.advance();
    if (ch === '"') return;
    if (ch === '\\') {
      if (s.eof()) break;
      s.advance();
    }
    if (ch === '\n') s.fail('invalid newline in string');
  }
  s.fail('unterminated string');
}

// Skips a raw string inside a template expression.
function skipRawString(s) {
  s.advance(); // opening `
  while (!s.eof()) if (s.advance() === '`') return;
  s.fail('unterminated raw string');
}

// The source of one template expression: the scanner is just past its `{`, and this reads to the matching
// `}`, counting nested braces and stepping over strings, raw strings, nested template strings and comments.
function scanExprSource(s) {
  const start = s.pos;
  let depth = 1;
  while (!s.eof()) {
    const ch = s.peek();
    if (ch === '"') skipString(s);
    else if (ch === '`') skipRawString(s);
    else if (ch === '$' && (s.peek(1) === '"' || s.peek(1) === '`')) scanTemplate(s);
    else if (ch === '#') while (!s.eof() && s.peek() !== '\n') s.advance();
    else if (ch === '{') { depth += 1; s.advance(); }
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        const source = s.source.slice(start, s.pos);
        s.advance(); // closing }
        return source;
      }
      s.advance();
    } else s.advance();
  }
  s.fail('unterminated template expression');
}

// The parts of the template string at the scanner (`$` then `"` or a backtick), consuming it whole.
// Returns {parts, multiline}: text parts decoded, expression parts as {expr: source}.
function scanTemplate(s) {
  s.advance(); // $
  const quote = s.advance(); // " or `
  const multiline = quote === '`';
  const parts = [];
  let text = '';
  const flush = () => { if (text !== '') { parts.push(text.toWellFormed()); text = ''; } };
  for (;;) {
    if (s.eof()) s.fail('unterminated template string');
    const ch = s.peek();
    if (ch === quote) {
      s.advance();
      flush();
      return { parts, multiline };
    }
    if (ch === '{') {
      s.advance();
      flush();
      parts.push({ expr: scanExprSource(s) });
      continue;
    }
    if (ch === '\\') {
      if (multiline) {
        if (s.peek(1) === '{') { s.advance(); s.advance(); text += '{'; }
        else text += s.advance();
      } else {
        s.advance();
        text += readEscape(s);
      }
      continue;
    }
    if (!multiline) {
      if (ch === '\n') s.fail('invalid newline in string');
      if (ch.charCodeAt(0) < 0x20 && ch !== '\r' && ch !== '\t') s.fail('invalid control character in string');
    }
    // A CRLF in the raw form is written as it stands; advance() takes both characters.
    if (ch === '\r' && s.peek(1) === '\n') text += '\r\n';
    text += s.advance();
    if (ch === '\r' && text.endsWith('\r\n\r')) text = text.slice(0, -1);
  }
}

/** The lexeme of `$`: one `template` token whose value is {parts, multiline}. */
export function lexTemplate(s, nl) {
  const { pos: start, line, col } = s;
  const value = scanTemplate(s);
  return { type: 'template', value, text: s.source.slice(start, s.pos), start, end: s.pos, line, col, nl };
}
