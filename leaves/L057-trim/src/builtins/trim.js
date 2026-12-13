// L057-trim: trim, trim_left, trim_right, trim_prefix, trim_suffix, trim_space. Its row is in DESIGN.md
// "Leaves".
//
// OPA's trim builtins (topdown/builtins.go: builtinTrim, builtinTrimLeft, builtinTrimRight,
// builtinTrimPrefix, builtinTrimSuffix, builtinTrimSpace) are Go's strings.Trim / TrimLeft / TrimRight /
// TrimPrefix / TrimSuffix / TrimSpace verbatim. The cutset of trim/trim_left/trim_right is a set of runes:
// every leading/trailing rune of the string that appears anywhere in the cutset is removed, repeatedly; an
// empty cutset removes nothing. trim_prefix/trim_suffix remove the whole second string once, only when it
// is a prefix/suffix (an empty one always is, and changes nothing). trim_space removes leading/trailing
// runes for which Go's unicode.IsSpace holds: the Latin-1 set '\t', '\n', '\v', '\f', '\r', ' ', U+0085,
// U+00A0, plus the Unicode space category (Zs) and U+2028/U+2029 — note U+0085 is in and U+FEFF (which
// JavaScript's \s matches) is out, so the set is spelled out below rather than borrowed from \s.
//
// Strings here are sequences of code points (invalid UTF-8 already arrived as one U+FFFD per byte, which is
// how Go's rune decoding reads it too), so trimming walks code points, never UTF-16 units: an astral rune
// in the cutset trims whole, and half of one never does. Operand types are the catalogue's (string,
// string) / (string); a wrong type at run time is refused in OPA's words via core/operands.js.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

// Go unicode.IsSpace: Latin-1 whitespace plus the Unicode White_Space property's remaining code points.
const SPACE = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, // \t \n \v \f \r space, NEL, NBSP
  0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

const runes = (s) => [...s];

/** `s` with leading runes satisfying `cut` removed (Go strings.TrimLeftFunc). */
function trimLeftFunc(s, cut) {
  const rs = runes(s);
  let i = 0;
  while (i < rs.length && cut(rs[i])) i += 1;
  return i === 0 ? s : rs.slice(i).join('');
}

/** `s` with trailing runes satisfying `cut` removed (Go strings.TrimRightFunc). */
function trimRightFunc(s, cut) {
  const rs = runes(s);
  let i = rs.length;
  while (i > 0 && cut(rs[i - 1])) i -= 1;
  return i === rs.length ? s : rs.slice(0, i).join('');
}

const inCutset = (cutset) => {
  const set = new Set(runes(cutset));
  return (r) => set.has(r);
};

function twoStrings(name, args) {
  return [operandOf(name, 1, args[0], 'string'), operandOf(name, 2, args[1], 'string')];
}

defineBuiltin('trim', {
  fn: (args) => {
    const [s, cutset] = twoStrings('trim', args);
    if (cutset === '') return s;
    const cut = inCutset(cutset);
    return trimRightFunc(trimLeftFunc(s, cut), cut);
  },
});

defineBuiltin('trim_left', {
  fn: (args) => {
    const [s, cutset] = twoStrings('trim_left', args);
    return cutset === '' ? s : trimLeftFunc(s, inCutset(cutset));
  },
});

defineBuiltin('trim_right', {
  fn: (args) => {
    const [s, cutset] = twoStrings('trim_right', args);
    return cutset === '' ? s : trimRightFunc(s, inCutset(cutset));
  },
});

defineBuiltin('trim_prefix', {
  fn: (args) => {
    const [s, prefix] = twoStrings('trim_prefix', args);
    return s.startsWith(prefix) ? s.slice(prefix.length) : s;
  },
});

defineBuiltin('trim_suffix', {
  fn: (args) => {
    const [s, suffix] = twoStrings('trim_suffix', args);
    return suffix !== '' && s.endsWith(suffix) ? s.slice(0, s.length - suffix.length) : s;
  },
});

defineBuiltin('trim_space', {
  fn: (args) => {
    const s = operandOf('trim_space', 1, args[0], 'string');
    const cut = (r) => SPACE.has(r.codePointAt(0));
    return trimRightFunc(trimLeftFunc(s, cut), cut);
  },
});
