// L081-semver: `semver.is_valid` and `semver.compare`. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/builtins.go: builtinSemverIsValid, builtinSemverCompare) parses both operands with
// Masterminds/semver's StrictNewVersion: a full SemVer 2.0.0 version and nothing else — MAJOR.MINOR.PATCH with no
// leading zeroes (and each segment within uint64, ParseUint's range), an optional pre-release of dot-separated
// [0-9A-Za-z-] identifiers (non-empty, numeric ones without leading zeroes), and optional build metadata of
// dot-separated [0-9A-Za-z-] identifiers (non-empty, leading zeroes allowed). A leading `v`, a missing segment, an
// empty pre-release or build section (`1.2.3-`, `1.2.3+`) are all invalid.
//
// `semver.is_valid` takes `any`: a non-string is false, never an error. `semver.compare` takes two strings (the
// catalogue's type check refuses other types before this runs); an invalid one is eval_builtin_error
// `semver.compare: operand <pos>: string "<text>" is not a valid SemVer`, operand 1 checked first. Precedence is
// SemVer section 11: major, minor, patch numerically; a pre-release is lower than the release; pre-release
// identifiers compare numerically when both numeric, numeric below alphanumeric, alphanumeric in ASCII order, and a
// shorter identifier list below a longer one it prefixes. Build metadata is ignored. The answer is -1, 0 or 1.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { quote } from '../core/text.js';

const UINT64_MAX = 18446744073709551615n;
const SEGMENT = /^(0|[1-9][0-9]*)$/;
const IDENTIFIER = /^[0-9A-Za-z-]+$/;
const NUMERIC = /^[0-9]+$/;

/** The parsed strict SemVer of `text` — {core: [major, minor, patch] as BigInt, pre: [identifier, ...]} — or null. */
export function parseSemver(text) {
  if (typeof text !== 'string' || text === '') return null;
  let rest = text;
  const plus = rest.indexOf('+');
  if (plus !== -1) {
    const metadata = rest.slice(plus + 1);
    rest = rest.slice(0, plus);
    if (!metadata.split('.').every((id) => IDENTIFIER.test(id))) return null;
  }
  let pre = [];
  const dash = rest.indexOf('-');
  if (dash !== -1) {
    const preText = rest.slice(dash + 1);
    rest = rest.slice(0, dash);
    pre = preText.split('.');
    for (const id of pre) {
      if (!IDENTIFIER.test(id)) return null;
      if (NUMERIC.test(id) && id.length > 1 && id[0] === '0') return null;
    }
  }
  const parts = rest.split('.');
  if (parts.length !== 3) return null;
  const core = [];
  for (const part of parts) {
    if (!SEGMENT.test(part)) return null;
    const value = BigInt(part);
    if (value > UINT64_MAX) return null;
    core.push(value);
  }
  return { core, pre };
}

function comparePre(a, b) {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i += 1) {
    if (a[i] === b[i]) continue;
    const aNum = NUMERIC.test(a[i]);
    const bNum = NUMERIC.test(b[i]);
    if (aNum && bNum) {
      // No leading zeroes, so the longer digit string is the larger number.
      if (a[i].length !== b[i].length) return a[i].length < b[i].length ? -1 : 1;
      return a[i] < b[i] ? -1 : 1;
    }
    if (aNum !== bNum) return aNum ? -1 : 1;
    return a[i] < b[i] ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

/** -1, 0 or 1: the precedence of parsed version `a` against parsed version `b`, build metadata ignored. */
export function compareSemver(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1;
  }
  return comparePre(a.pre, b.pre);
}

defineBuiltin('semver.is_valid', {
  fn: ([value]) => parseSemver(value) !== null,
});

defineBuiltin('semver.compare', {
  fn: ([a, b]) => {
    const parsed = [a, b].map((value, i) => {
      operandOf('semver.compare', i + 1, value, 'string');
      const version = parseSemver(value);
      if (version === null) {
        throw builtinError('semver.compare', `operand ${i + 1}: string ${quote(value)} is not a valid SemVer`);
      }
      return version;
    });
    return num(compareSemver(parsed[0], parsed[1]));
  },
});
