// L026-array-compr: Array comprehensions `[t | body]`. Its row is in DESIGN.md "Leaves".
//
// The syntax entry is called with the head term read and the `|` consumed; what follows is the body, up to the
// closing bracket. The body sees the variables bound around the comprehension (capture is plain lookup: after the
// locals stage a declared local of the body has a name of its own), and nothing the body binds escapes: the
// comprehension yields its array once, under the env it was given.
//
// For every way the body holds, the head term is evaluated under that way's bindings and appended, in body order,
// duplicates kept; a way whose head term is undefined contributes no element. A body that never holds gives `[]`.

import { evalBody, evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { arrayOf } from '../core/value.js';

/** `[t | body]`, its `[` the token `open`, `term` read and the `|` consumed. */
function parseArrayCompr(p, term, open) {
  if (p.at(']')) p.fail('unexpected ] token');
  const body = p.parseBody(']');
  return { kind: 'ArrayCompr', text: p.text(open), term, body };
}

function* evalArrayCompr(node, env) {
  const items = [];
  for (const bodyEnv of evalBody(node.body, env)) {
    for (const [value] of evaluate(node.term, bodyEnv)) items.push(value);
  }
  yield [arrayOf(items), env];
}

defineSyntax('comprehension', 'array', parseArrayCompr);
defineNode('ArrayCompr', evalArrayCompr);
