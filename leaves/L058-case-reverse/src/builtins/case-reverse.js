// L058-case-reverse: lower, upper (Go's per-rune case maps), strings.reverse. Its row is in DESIGN.md "Leaves".
//
// OPA's lower/upper are Go's strings.ToLower/ToUpper: unicode.ToLower/ToUpper applied rune by rune, i.e. the
// Unicode *simple* case mapping, always one rune in, one rune out, with no context. That differs from
// JavaScript's String.prototype.toLowerCase/toUpperCase, which use the *full* mappings and context: "ß" upper
// is "SS" there but stays "ß" in Go, "İ" (U+0130) lower is "i̇" there but stays "İ" in Go, and a word-final
// "Σ" lower is "ς" there but "σ" in Go. Mapping each code point on its own removes the context, and wherever
// the full mapping of a single code point is not exactly one code point, the simple mapping is the code point
// itself (the full mapping exists precisely where no simple one does), so those stand unchanged.
//
// strings.reverse reverses by rune (code point), not by grapheme cluster: combining marks and emoji modifiers
// move on their own. A lone surrogate cannot occur in a Go string (decoding invalid UTF-8 yields U+FFFD), so
// one here likewise becomes U+FFFD in all three builtins.
//
// Operand refusals are in OPA's words via core/operands.js; strings.reverse reports under the name "reverse".

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const REPLACEMENT = '�';

/** The string's runes: code points, with any lone surrogate read as U+FFFD as Go's UTF-8 decoding would. */
function runes(text) {
  const out = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    out.push(cp >= 0xd800 && cp <= 0xdfff ? REPLACEMENT : ch);
  }
  return out;
}

/** Go's strings.ToLower/ToUpper: the simple case mapping of each rune, context-free, one rune out per rune in. */
function mapCase(text, upper) {
  let out = '';
  for (const ch of runes(text)) {
    const mapped = upper ? ch.toUpperCase() : ch.toLowerCase();
    out += [...mapped].length === 1 ? mapped : ch;
  }
  return out;
}

defineBuiltin('lower', { fn: ([s]) => mapCase(operandOf('lower', 1, s, 'string'), false) });
defineBuiltin('upper', { fn: ([s]) => mapCase(operandOf('upper', 1, s, 'string'), true) });
defineBuiltin('strings.reverse', {
  fn: ([s]) => runes(operandOf('reverse', 1, s, 'string')).reverse().join(''),
});
