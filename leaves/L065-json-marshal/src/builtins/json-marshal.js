// L065-json-marshal: json.marshal: Go's encoding of a value (DESIGN.md "Leaves").
//
// OPA's builtin (topdown/json.go: builtinJSONMarshal) is Go's encoding/json Marshal over the operand's
// ast.Value, whose own MarshalJSON methods decide the shape: a set is the array of its elements in
// compare() order, an object is written in compare() order of its keys with a non-string key written as
// that key's JSON text (so {1: "a", "1": "b"} writes both pairs, in that order), a number keeps its text
// (1.0 and 1e3 marshal as written; arithmetic's own texts are already canonical), and a string is Go's
// encoder string: `"` and `\` escaped, \n \r \t named, every other control character \u00xx (so \b and \f
// are \u0008 and \u000c, not JSON.stringify's \b and \f), and the HTML escaping Go's Marshal applies by
// default — <, > and & as \u003c, \u003e and \u0026, U+2028 and U+2029 as \u2028 and \u2029. Everything
// else, DEL and non-ASCII included, stands as itself. A lone surrogate cannot stand in a Rego string
// (the readers replace it with U+FFFD, as Go's decoder does); toWellFormed keeps that true here too.
//
// The catalogue declares the operand `any`: nothing is refused and marshaling a Rego value never fails,
// so the builtin never throws. marshal(value) is exported for L066-json-marshal-options and the other
// leaves below this one (DESIGN.md "Shared exports").

import { InternalError } from '../core/errors.js';
import { RegoNumber } from '../core/number.js';
import { defineBuiltin } from '../core/registry.js';
import { RegoObject, RegoSet, isString } from '../core/value.js';

const ESCAPES = {
  '"': '\\"',
  '\\': '\\\\',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};
const NEEDS_ESCAPE = /["\\<>&\u0000-\u001f\u2028\u2029]/g;

/** `text` as Go's encoder writes a string, quotes included. */
function goString(text) {
  const body = text.toWellFormed().replace(
    NEEDS_ESCAPE,
    (ch) => ESCAPES[ch] ?? `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return `"${body}"`;
}

/** The JSON text of a scalar, or null when `value` is a composite. */
function scalarText(value) {
  if (value === null) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (value instanceof RegoNumber) return value.text;
  if (isString(value)) return goString(value);
  return null;
}

function pushSeq(stack, items) {
  stack.push(']');
  for (let i = items.length - 1; i >= 0; i -= 1) {
    stack.push({ v: items[i] });
    if (i > 0) stack.push(',');
  }
}

function pushObject(stack, obj) {
  const entries = obj.entries();
  stack.push('}');
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const [key, value] = entries[i];
    // A non-string key stands as its own JSON text, itself written as a string.
    stack.push({ v: value }, isString(key) ? `${goString(key)}:` : { key });
    if (i > 0) stack.push(',');
  }
}

/** marshal(value): the JSON text json.marshal writes for `value`. */
export function marshal(value) {
  const fast = scalarText(value);
  if (fast !== null) return fast;
  const parts = [];
  const stack = [{ v: value }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (typeof item === 'string') {
      parts.push(item);
      continue;
    }
    if ('key' in item) {
      parts.push(`${goString(marshal(item.key))}:`);
      continue;
    }
    const v = item.v;
    const s = scalarText(v);
    if (s !== null) {
      parts.push(s);
    } else if (Array.isArray(v)) {
      parts.push('[');
      pushSeq(stack, v);
    } else if (v instanceof RegoSet) {
      parts.push('[');
      pushSeq(stack, v.values());
    } else if (v instanceof RegoObject) {
      parts.push('{');
      pushObject(stack, v);
    } else {
      throw new InternalError(`not a Rego value: ${String(v)}`);
    }
  }
  return parts.join('');
}

defineBuiltin('json.marshal', { fn: ([value]) => marshal(value) });
