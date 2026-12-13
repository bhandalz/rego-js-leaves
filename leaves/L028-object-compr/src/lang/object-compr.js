// L028-object-compr: Object comprehensions `{k: v | body}` and their key conflict. Its row is in DESIGN.md
// "Leaves".
//
// The syntax entry is called with the first entry's key and value read and the `|` consumed; what follows is the
// body, up to the closing brace. The body sees the variables bound around the comprehension (capture is plain
// lookup: after the locals stage a declared local of the body has a name of its own), and nothing the body binds
// escapes: the comprehension yields its object once, under the env it was given.
//
// For every way the body holds, the key and the value are evaluated under that way's bindings; a way whose key or
// value is undefined contributes no entry. Two entries with equal keys and equal values are one entry; equal keys
// with differing values are the eval conflict `object keys must be unique`, as OPA reports it.

import { CODES, regoError } from '../core/errors.js';
import { evalBody, evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { equal, keyOf, objectOf } from '../core/value.js';

/** `{k: v | body}`, its `{` the token `open`, `[key, value]` read and the `|` consumed. */
function parseObjectCompr(p, [key, value], open) {
  if (p.at('}')) p.fail('unexpected } token');
  const body = p.parseBody('}');
  return { kind: 'ObjectCompr', text: p.text(open), key, value, body };
}

function* evalObjectCompr(node, env) {
  const entries = new Map();
  for (const bodyEnv of evalBody(node.body, env)) {
    for (const [key, keyEnv] of evaluate(node.key, bodyEnv)) {
      for (const [value] of evaluate(node.value, keyEnv)) {
        const id = keyOf(key);
        const known = entries.get(id);
        if (known !== undefined && !equal(known[1], value)) {
          throw regoError(CODES.evalConflict, 'object keys must be unique');
        }
        if (known === undefined) entries.set(id, [key, value]);
      }
    }
  }
  yield [objectOf([...entries.values()]), env];
}

defineSyntax('comprehension', 'object', parseObjectCompr);
defineNode('ObjectCompr', evalObjectCompr);
