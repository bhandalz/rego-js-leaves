// L073-re2 helper: escape and character-class parsing for re2/translate.js's Parser —
// backslash escapes, \Q...\E, hex/octal, \p{...} Unicode groups, and [...] classes with
// POSIX/Perl components. Mixed into Parser.prototype by translate.js.

import { PERL, POSIX, SCRIPTS, SCRIPT_NAMES, SIMPLE_ESCAPES, combineClass, escapeClassChar, escapeLiteral } from './classes.js';

export const escapeMethods = {
  // A backslash escape outside a class. this.pos is past the backslash.
  escape(flags) {
    const ch = this.s[this.pos];
    if (ch === undefined) this.fail('trailing backslash at end of expression', '');
    this.pos++;
    if (SIMPLE_ESCAPES[ch]) return { text: SIMPLE_ESCAPES[ch] };
    switch (ch) {
      case 'A': return { text: '(?<![\\s\\S])', assertion: true };
      case 'z': return { text: '(?![\\s\\S])', assertion: true };
      case 'b': return { text: '\\b', assertion: true };
      case 'B': return { text: '\\B', assertion: true };
      case 'd': case 's': case 'w': return { text: `[${PERL[ch]}]` };
      case 'D': case 'S': case 'W': return { text: `[^${PERL[ch.toLowerCase()]}]` };
      case 'p': case 'P': return { text: this.unicodeClass(ch === 'P') };
      case 'Q': return { text: this.quoted() };
      case 'x': return { text: escapeLiteral(this.hexEscape()) };
      case 'C': this.fail('invalid escape sequence', '\\C'); break;
      default:
        if (ch >= '0' && ch <= '7') return { text: escapeLiteral(this.octalEscape(ch)) };
        if (/[A-Za-z0-9]/.test(ch)) this.fail('invalid escape sequence', `\\${ch}`);
        return { text: escapeLiteral(ch) };
    }
    return { text: '' };
  },

  // \Q ... \E (or end of pattern): literal text.
  quoted() {
    let out = '';
    while (this.pos < this.s.length) {
      if (this.s.startsWith('\\E', this.pos)) {
        this.pos += 2;
        return out || '(?:)';
      }
      out += escapeLiteral(this.s[this.pos++]);
    }
    return out || '(?:)';
  },

  hexEscape() {
    if (this.peek() === '{') {
      const end = this.s.indexOf('}', this.pos);
      const body = end < 0 ? '' : this.s.slice(this.pos + 1, end);
      if (end < 0 || !/^[0-9A-Fa-f]+$/.test(body)) this.fail('invalid character class range', `\\x{${body}}`);
      this.pos = end + 1;
      const cp = parseInt(body, 16);
      if (cp > 0x10ffff) this.fail('invalid escape sequence', `\\x{${body}}`);
      return String.fromCodePoint(cp);
    }
    const body = this.s.slice(this.pos, this.pos + 2);
    if (!/^[0-9A-Fa-f]{2}$/.test(body)) this.fail('invalid escape sequence', `\\x${body}`);
    this.pos += 2;
    return String.fromCharCode(parseInt(body, 16));
  },

  // Go octal escapes are exactly three digits (\101); \1 alone is an invalid escape
  // (backreferences do not exist in RE2).
  octalEscape(first) {
    const rest = this.s.slice(this.pos, this.pos + 2);
    if (!/^[0-7]{2}$/.test(rest)) this.fail('invalid escape sequence', `\\${first}`);
    this.pos += 2;
    return String.fromCharCode(parseInt(first + rest, 8) & 0xff);
  },

  // \pL, \p{Lu}, \p{Greek}, \p{^L}: a JS \p{...} (or \P{...}) class.
  unicodeClass(negated) {
    let name;
    if (this.peek() === '{') {
      const end = this.s.indexOf('}', this.pos);
      if (end < 0) this.fail('missing closing }', this.s.slice(this.pos - 2));
      name = this.s.slice(this.pos + 1, end);
      this.pos = end + 1;
    } else {
      name = this.s[this.pos++];
      if (name === undefined) this.fail('trailing backslash at end of expression', '');
    }
    if (name.startsWith('^')) {
      negated = !negated;
      name = name.slice(1);
    }
    const js = SCRIPT_NAMES[name] ? `Script=${SCRIPT_NAMES[name]}`
      : SCRIPTS.has(name) ? `Script=${name}` : name;
    try {
      // Validate against JS's Unicode data; Go's tables differ in corners, but a name JS refuses
      // is almost always one Go refuses too.
      new RegExp(`\\p{${js}}`, 'u');
    } catch {
      this.fail('invalid character class range', `\\p{${name}}`);
    }
    return `\\${negated ? 'P' : 'p'}{${js}}`;
  },

  // [...] with this.pos past '['. Returns JS source for one character atom.
  charClass() {
    const start = this.pos - 1;
    let negated = false;
    if (this.peek() === '^') {
      negated = true;
      this.pos++;
    }
    const items = []; // {neg, body}
    const nested = []; // nested [...] atoms, unioned in (RE2 nested classes)
    let first = true;
    for (;;) {
      const ch = this.peek();
      if (ch === undefined) this.fail('missing closing ]', this.s.slice(start));
      if (ch === ']' && !first) {
        this.pos++;
        break;
      }
      // RE2 class intersection: [a-z&&[^c]] — the rest of the class is the right operand.
      if (ch === '&' && this.s[this.pos + 1] === '&' && (items.length || nested.length)) {
        this.pos += 2;
        const left = this.classAtom(negated, items, nested);
        let right;
        if (this.peek() === '[') {
          this.pos++;
          right = this.charClass();
          if (this.peek() !== ']') this.fail('missing closing ]', this.s.slice(start));
          this.pos++;
        } else {
          right = this.charClassRest(start);
        }
        return `(?:(?=${left})${right})`;
      }
      first = false;
      // Nested class union: [a-z[0-9]] (a '[' that is not a POSIX class).
      if (ch === '[' && !/^\[:[a-z^]/.test(this.s.slice(this.pos))) {
        this.pos++;
        nested.push(this.charClass());
        continue;
      }
      // POSIX [:alpha:] / [:^alpha:]
      const posix = /^\[:(\^?)([a-z]+):\]/.exec(this.s.slice(this.pos));
      if (posix) {
        if (!(posix[2] in POSIX)) this.fail('invalid character class range', posix[0]);
        items.push({ neg: posix[1] === '^', body: POSIX[posix[2]] });
        this.pos += posix[0].length;
        continue;
      }
      const lo = this.classChar(start);
      if (lo.item) {
        items.push(lo.item);
        continue;
      }
      if (this.peek() === '-' && this.s[this.pos + 1] !== ']' && this.s[this.pos + 1] !== undefined) {
        this.pos++;
        const hi = this.classChar(start);
        if (hi.item) this.fail('invalid character class range', `${lo.ch}-${hi.text}`);
        if (lo.ch.codePointAt(0) > hi.ch.codePointAt(0)) {
          this.fail('invalid character class range', `${lo.ch}-${hi.ch}`);
        }
        items.push({ neg: false, body: `${escapeClassChar(lo.ch)}-${escapeClassChar(hi.ch)}` });
      } else {
        items.push({ neg: false, body: escapeClassChar(lo.ch) });
      }
    }
    return this.classAtom(negated, items, nested);
  },

  // The class atom for collected items plus nested-class atoms. Negation over a union with
  // nested atoms uses a negative lookahead, which JS classes cannot express directly.
  classAtom(negated, items, nested) {
    if (!nested.length) return combineClass(negated, items);
    const parts = [];
    if (items.length) parts.push(combineClass(false, items));
    parts.push(...nested);
    const union = parts.length === 1 ? parts[0] : `(?:${parts.join('|')})`;
    return negated ? `(?:(?!${union})[\\s\\S])` : union;
  },

  // The remainder of a class after && when it is not a nested [...]: items up to ']'.
  charClassRest(start) {
    const items = [];
    for (;;) {
      const ch = this.peek();
      if (ch === undefined) this.fail('missing closing ]', this.s.slice(start));
      if (ch === ']') { this.pos++; break; }
      const lo = this.classChar(start);
      if (lo.item) { items.push(lo.item); continue; }
      items.push({ neg: false, body: escapeClassChar(lo.ch) });
    }
    return combineClass(false, items);
  },

  // One element inside [...]: {ch} a literal character, or {item} a ready class fragment.
  classChar(classStart) {
    const ch = this.s[this.pos++];
    if (ch !== '\\') return { ch };
    const e = this.s[this.pos];
    if (e === undefined) this.fail('missing closing ]', this.s.slice(classStart));
    this.pos++;
    if (SIMPLE_ESCAPES[e]) return { ch: { a: '\x07', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' }[e] };
    switch (e) {
      case 'b': return { ch: '\b' };
      case 'd': case 's': case 'w': return { item: { neg: false, body: PERL[e] }, text: `\\${e}` };
      case 'D': case 'S': case 'W': return { item: { neg: true, body: PERL[e.toLowerCase()] }, text: `\\${e}` };
      case 'p': case 'P': {
        const body = this.unicodeClass(e === 'P');
        const neg = body.startsWith('\\P');
        return { item: { neg, body: neg ? body.replace('\\P', '\\p') : body }, text: body };
      }
      case 'x': return { ch: this.hexEscape() };
      case 'Q': {
        const lit = this.quoted();
        return { item: { neg: false, body: lit }, text: lit };
      }
      default:
        if (e >= '0' && e <= '7') return { ch: this.octalEscape(e) };
        if (/[A-Za-z0-9]/.test(e)) this.fail('invalid escape sequence', `\\${e}`);
        return { ch: e };
    }
  }
};
