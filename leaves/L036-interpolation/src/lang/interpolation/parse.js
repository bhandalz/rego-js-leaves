// The `template` term (DESIGN.md "The AST"): a Template node whose parts are the token's text strings and
// the term each template expression reads as. An expression is one term, read by the parser core as a
// one-literal query, so comprehensions, calls, refs and nested template strings inside it parse as they do
// anywhere; a `with` modifier on it is kept on the term, which the evaluator applies. Assignment and
// unification are body literals, not terms, and are refused here as OPA refuses them in a template string.

import { walk } from '../../core/ast-walk.js';
import { CODES, regoError } from '../../core/errors.js';
import { parseQuery } from '../../parser/parser.js';

let wildcards = 0;

// Each `_` of a sub-parse is named from zero again; rename them apart so two template expressions'
// wildcards, or one and the body's, are never the same variable.
function renameWildcards(node) {
  walk([node], (n) => {
    if (n.kind === 'Var' && /^_\$\d+$/.test(n.name)) n.name = `_$t${wildcards++}`;
  });
  return node;
}

function parseExprPart(source) {
  const body = parseQuery(source);
  if (body.length !== 1 || body[0].kind !== 'Expr' || body[0].negated) {
    throw regoError(CODES.parse, 'expected template expression');
  }
  const literal = body[0];
  const term = literal.term;
  if (term.kind === 'Call' && (term.infix === '=' || term.infix === ':=')) {
    throw regoError(CODES.parse, 'expected template expression');
  }
  if (literal.with.length > 0) term.with = literal.with;
  return renameWildcards(term);
}

/** parse(p, token): the Template node of a `template` token. */
export function parseTemplate(p, token) {
  const parts = token.value.parts.map((part) => (typeof part === 'string' ? part : parseExprPart(part.expr)));
  return { kind: 'Template', text: token.text, parts, multiline: token.value.multiline };
}
