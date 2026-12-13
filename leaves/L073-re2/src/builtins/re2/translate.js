// L073-re2 helper: Go's regexp (RE2) syntax translated to a JavaScript RegExp source, leftmost-first
// matching (Go's regexp default, like Perl and like JS). The translation is a small recursive-descent
// parse, not a textual rewrite, because flag scopes ((?i), (?s:...), (?U)) change what `.`, `^`, `$`
// and quantifiers mean, and because Go's parse errors must be reported in Go's own words.
//
// Go/RE2 vs JS differences handled here:
// - `.` is any character except newline (JS also excludes \r and U+2028/2029): emitted as [^\n], or
//   [\s\S] under flag s.
// - `^`/`$` are text anchors unless flag m (JS `$` also matches before a final newline): emitted as
//   lookarounds, never JS's own anchors.
// - \d \s \w are the ASCII Perl classes (JS \s is Unicode-wide): emitted as explicit classes.
// - \A and \z are the text anchors; \b/\B are ASCII word boundaries (JS's are too).
// - POSIX classes [:alpha:] (and [:^alpha:]) inside [...], \p{...}/\P{...} Unicode groups (script
//   names mapped to JS's Script= form), \Q...\E literal quoting, (?P<name>...) named groups,
//   \x{...} and octal escapes, {n,m} counted repetition (Go caps counts at 1000).
// - Constructs RE2 refuses (lookahead, backreferences, possessive quantifiers, \C, (?x), ...) are
//   refused here too, with Go's parse message, so regex.is_valid answers false for them.

/** A Go regexp parse failure: `message` is Go's whole `error parsing regexp: ...` text. */
export class RegexParseError extends Error {
  constructor(detail, expr) {
    super(`error parsing regexp: ${detail}: \`${expr}\``);
    this.name = 'RegexParseError';
  }
}

import { escapeLiteral } from './classes.js';
import { escapeMethods } from './parse-escapes.js';

/**
 * Translate Go regexp source `pattern` to {source, groupNames}: JS RegExp source (to compile with
 * flags 'du') and the capture group names in order (null for unnamed). Throws RegexParseError with
 * Go's message on a pattern Go refuses.
 */
export function translateRegex(pattern) {
  const p = new Parser(pattern);
  const source = p.alternation({ i: false, m: false, s: false, U: false });
  if (p.pos < pattern.length) p.fail('unexpected )', pattern.slice(p.pos));
  return { source, groupNames: p.groupNames };
}

class Parser {
  constructor(pattern) {
    this.s = pattern;
    this.pos = 0;
    this.groupNames = [];
  }

  fail(detail, expr) {
    throw new RegexParseError(detail, expr ?? this.s);
  }

  peek() {
    return this.s[this.pos];
  }

  // alternation := concat ('|' concat)*   — stops at ')' or end.
  alternation(flags) {
    const parts = [this.concat(flags)];
    while (this.peek() === '|') {
      this.pos++;
      parts.push(this.concat(flags));
    }
    return parts.join('|');
  }

  concat(flags) {
    const segments = []; // [caseInsensitive, text]
    let cur = flags;
    const push = (text) => {
      const last = segments[segments.length - 1];
      if (last && last[0] === cur.i) last[1] += text;
      else segments.push([cur.i, text]);
    };
    for (;;) {
      const ch = this.peek();
      if (ch === undefined || ch === '|' || ch === ')') {
        return segments.map(([i, t]) => (i === flags.i ? t : `(?${i ? 'i' : '-i'}:${t})`)).join('');
      }
      if (ch === '*' || ch === '+' || ch === '?') {
        this.fail('missing argument to repetition operator', ch);
      }
      if (ch === '{' && this.repeatAt(this.pos)) {
        this.fail('missing argument to repetition operator', this.repeatText(this.pos));
      }
      const atom = this.atom(cur);
      if (atom.flags) { // a bare (?i) directive: applies to the rest of this group
        cur = atom.flags;
        continue;
      }
      const quantified = '*+?'.includes(this.peek() ?? '') || (this.peek() === '{' && this.repeatAt(this.pos));
      const text = atom.assertion && quantified ? `(?:${atom.text})` : atom.text;
      push(text + this.quantifier(cur, atom));
    }
  }

  // The {n} / {n,} / {n,m} at `at`, as {min, max, end}, or null when '{' is a literal there.
  repeatAt(at) {
    const m = /^\{(\d+)(,(\d*))?\}/.exec(this.s.slice(at));
    if (!m) return null;
    return {
      min: Number(m[1]),
      max: m[2] === undefined ? Number(m[1]) : (m[3] === '' ? Infinity : Number(m[3])),
      end: at + m[0].length,
      text: m[0],
    };
  }

  repeatText(at) {
    return this.repeatAt(at)?.text ?? '{';
  }

  quantifier(flags, atom) {
    const ch = this.peek();
    let q = '';
    if (ch === '*' || ch === '+' || ch === '?') {
      q = ch;
      this.pos++;
    } else if (ch === '{') {
      const r = this.repeatAt(this.pos);
      if (!r) return '';
      if (r.min > 1000 || (r.max !== Infinity && (r.max > 1000 || r.min > r.max))) {
        this.fail('invalid repeat count', r.text);
      }
      q = r.text;
      this.pos = r.end;
    } else {
      return '';
    }
    void atom;
    let lazy = false;
    if (this.peek() === '?') {
      lazy = true;
      this.pos++;
    } else if (this.peek() === '+') {
      this.fail('invalid nested repetition operator', `${q}+`);
    }
    if (flags.U) lazy = !lazy;
    return q + (lazy ? '?' : '');
  }

  // One atom: {text} for JS source, {flags} for a bare (?i) directive, assertion for zero-width.
  atom(flags) {
    const ch = this.s[this.pos++];
    switch (ch) {
      case '.': return { text: flags.s ? '[\\s\\S]' : '[^\\n]' };
      case '^': return { text: flags.m ? '(?:(?<![\\s\\S])|(?<=\\n))' : '(?<![\\s\\S])', assertion: true };
      case '$': return { text: flags.m ? '(?=(?:\\n|(?![\\s\\S])))' : '(?![\\s\\S])', assertion: true };
      case '(': return this.group(flags);
      case '[': return { text: this.charClass() };
      case '\\': return this.escape(flags);
      default: return { text: escapeLiteral(ch) };
    }
  }

  group(flags) {
    const rest = this.s.slice(this.pos);
    if (!rest.startsWith('?')) {
      this.groupNames.push(null);
      const inner = this.alternation(flags);
      this.expectClose();
      return { text: `(${inner})` };
    }
    let m = /^\?P<([A-Za-z0-9_]+)>/.exec(rest) ?? /^\?<([A-Za-z0-9_]+)>/.exec(rest);
    if (m) {
      this.pos += m[0].length;
      this.groupNames.push(m[1]);
      const inner = this.alternation(flags);
      this.expectClose();
      // JS group names must be identifiers; Go allows digits/underscore anywhere. Emit unnamed and
      // keep the name in groupNames (exec() reports names from there).
      return { text: `(${inner})` };
    }
    if (rest.startsWith('?:')) {
      this.pos += 2;
      const inner = this.alternation(flags);
      this.expectClose();
      return { text: `(?:${inner})` };
    }
    m = /^\?([imsU]*)(?:-([imsU]*))?([:)])/.exec(rest);
    if (m && (m[1] || m[2])) {
      this.pos += m[0].length;
      const next = { ...flags };
      for (const f of m[1]) next[f] = true;
      for (const f of m[2] ?? '') next[f] = false;
      if (m[3] === ')') return { flags: next };
      const inner = this.alternation(next);
      this.expectClose();
      return { text: next.i === flags.i ? `(?:${inner})` : `(?${next.i ? 'i' : '-i'}:${inner})` };
    }
    const bad = /^\?[A-Za-z<>=!:]?/.exec(rest)?.[0] ?? '?';
    this.fail('invalid or unsupported Perl syntax', `(${bad}`);
  }

  expectClose() {
    if (this.peek() !== ')') this.fail('missing closing )', this.s);
    this.pos++;
  }
}

Object.assign(Parser.prototype, escapeMethods);
