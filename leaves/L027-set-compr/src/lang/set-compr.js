// L027-set-compr: Set comprehensions `{t | body}`. Its row is in DESIGN.md "Leaves".
//
// The syntax entry is called with the head term read and the `|` consumed; what follows is the body, up to the
// closing brace. The body sees the variables bound around the comprehension (capture is plain lookup: after the
// locals stage a declared local of the body has a name of its own), and nothing the body binds escapes: the
// comprehension yields its set once, under the env it was given.
//
// For every way the body holds, the head term is evaluated under that way's bindings and added to the set; equal
// values are one element (the first spelling stands, as in a set term), and a way whose head term is undefined
// contributes no element. A body that never holds gives the empty set.

import { evalBody, evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { setOf } from '../core/value.js';

/** `{t | body}`, its `{` the token `open`, `term` read and the `|` consumed. */
function parseSetCompr(p, term, open) {
  if (p.at('}')) p.fail('unexpected } token');
  const body = p.parseBody('}');
  return { kind: 'SetCompr', text: p.text(open), term, body };
}

function* evalSetCompr(node, env) {
  const items = [];
  for (const bodyEnv of evalBody(node.body, env)) {
    for (const [value] of evaluate(node.term, bodyEnv)) items.push(value);
  }
  yield [setOf(items), env];
}

defineSyntax('comprehension', 'set', parseSetCompr);
defineNode('SetCompr', evalSetCompr);
