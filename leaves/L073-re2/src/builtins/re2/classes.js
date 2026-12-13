// L073-re2 helper: the character-class tables and assembly for re2/translate.js — Go's POSIX
// classes, the ASCII Perl classes, Unicode script names, and combining class items (including
// negated components JS classes cannot express directly) into one JS atom.

export const POSIX = {
  alnum: '0-9A-Za-z',
  alpha: 'A-Za-z',
  ascii: '\\x00-\\x7F',
  blank: '\\t ',
  cntrl: '\\x00-\\x1F\\x7F',
  digit: '0-9',
  graph: '!-~',
  lower: 'a-z',
  print: ' -~',
  punct: "!-/:-@\\[-`{-~",
  space: '\\t\\n\\v\\f\\r ',
  upper: 'A-Z',
  word: '0-9A-Za-z_',
  xdigit: '0-9A-Fa-f',
};

export const PERL = {
  d: '0-9',
  s: '\\t\\n\\f\\r ',
  w: '0-9A-Za-z_',
};

// Go's unicode script names that JS knows only as \p{Script=Name}. Category names (L, Lu, Nd, ...)
// and a few property names pass through unchanged.
export const SCRIPTS = new Set((
  'Adlm Aghb Ahom Arab Armi Armn Avst Bali Bamu Bass Batak Beng Bhks Bopo Brah Brai Bugi Buhd Cakm Cans Cari '
  + 'Cham Cher Chrs Cirt Copt Cpmn Cprt Cyrl Cyrs Deva Diak Dogr Dsrt Dupl Egyp Elba Elym Ethi Geor Glag Gong '
  + 'Gonm Goth Gran Grek Gujr Guru Hang Hani Hano Hatr Hebr Hira Hluw Hmng Hmnp Hrkt Hung Ital Java Kali Kana '
  + 'Khar Khmr Khoj Kits Knda Kthi Lana Lao Latn Latf Latg Lepc Limb Lina Linb Lisu Lyci Lydi Mahj Maka Mand '
  + 'Mani Marc Mend Merc Mero Mlym Modi Mong Mro Mtei Mult Mymr Narb Nbat Newa Nko Nshu Ogam Olch Orkh Orya '
  + 'Osge Osma Palm Pauc Perm Phag Phlp Phlv Phnx Plrd Prti Qaac Qaai Rjng Rohg Runic Samr Sarb Saur Sgnw '
  + 'Shaw Shui Sind Sinh Sogd Sogo Sora Soyo Sund Syrc Syre Syrj Syrn Tagb Tagr Tale Talu Taml Tavt Telu Tfng '
  + 'Tglg Thaa Thai Tibt Tirh Tnsa Ugar Vai Vith Wara Wcho Xpeo Xsux Yiii Zanab Zinh Zyyy Zzzz'
).split(' '));
export const SCRIPT_NAMES = {
  Arabic: 'Arab', Armenian: 'Armn', Bengali: 'Beng', Bopomofo: 'Bopo', Cyrillic: 'Cyrl',
  Devanagari: 'Deva', Ethiopic: 'Ethi', Georgian: 'Geor', Greek: 'Grek', Gujarati: 'Gujr',
  Gurmukhi: 'Guru', Han: 'Hani', Hangul: 'Hang', Hebrew: 'Hebr', Hiragana: 'Hira', Kannada: 'Knda',
  Katakana: 'Kana', Khmer: 'Khmr', Lao: 'Laoo', Latin: 'Latn', Malayalam: 'Mlym', Mongolian: 'Mong',
  Myanmar: 'Mymr', Oriya: 'Orya', Sinhala: 'Sinh', Tamil: 'Taml', Telugu: 'Telu', Thai: 'Thai',
  Tibetan: 'Tibt',
};

/** Escape one literal character for JS regex source (outside a class). */
export function escapeLiteral(ch) {
  return /[\\^$.*+?()[\]{}|/]/.test(ch) ? `\\${ch}` : ch;
}

/** Escape one literal character for JS regex source inside a character class. */
export function escapeClassChar(ch) {
  if (ch === '\\' || ch === ']' || ch === '^' || ch === '-' || ch === '[') return `\\${ch}`;
  const cp = ch.codePointAt(0);
  if (cp < 0x20 || cp === 0x7f) return `\\x${cp.toString(16).padStart(2, '0')}`;
  return ch;
}

export const SIMPLE_ESCAPES = { a: '\\x07', f: '\\f', n: '\\n', r: '\\r', t: '\\t', v: '\\v' };


// Assemble class items into one JS atom, using alternation/lookahead when a negated component
// ([:^digit:], \D, \P{...}) sits inside a larger class, which JS classes cannot express directly.
export function combineClass(negated, items) {
  const pos = items.filter((i) => !i.neg).map((i) => i.body).join('');
  const negs = items.filter((i) => i.neg).map((i) => i.body);
  if (negs.length === 0) return `[${negated ? '^' : ''}${pos}]`;
  if (!negated) {
    const parts = [];
    if (pos) parts.push(`[${pos}]`);
    for (const n of negs) parts.push(`[^${n}]`);
    return parts.length === 1 ? parts[0] : `(?:${parts.join('|')})`;
  }
  // [^ pos ¬n1 ¬n2 ] = n1 ∩ n2 ∩ ¬pos
  const look = negs.map((n) => `(?=[${n}])`).join('');
  return `(?:${look}${pos ? `[^${pos}]` : '[\\s\\S]'})`;
}
