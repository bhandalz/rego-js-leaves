// L021-not: Negation: `not expr`, undefined as true (DESIGN.md "Leaves"). A negated literal holds exactly when the
// literal it negates has no way to hold under the bindings around it: the inner expression is false, undefined, or
// (non-strict) a builtin error set aside. Nothing binds out of a negation, and an error OPA reports — a strict
// builtin error, a conflict — is reported through it. The explicit body `not { … }` negates a whole conjunction;
// variables it binds are its own, variables bound around it are seen inside.

import { evalBody, evalLiteral, intercept } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';
import { ASSIGN, UNIFY } from '../core/syntax.js';
import { makeBuiltinRef, tryCommaIn } from '../parser/expr.js';

// The expression literal after `not`, as the parser reads one of no leaf's: a term, `k, v in xs`, or a term
// unified or assigned (`not x = 1`; `not x := 1` is refused by the locals checks, as in OPA).
function parseNegatedExpr(p, start) {
  let term = tryCommaIn(p, p.parseTerm());
  if (p.at('=') || p.at(':=')) {
    const op = p.next();
    const right = p.parseTerm();
    term = {
      kind: 'Call',
      text: p.text(start),
      fn: makeBuiltinRef(op.value === ':=' ? ASSIGN : UNIFY),
      args: [term, right],
      target: null,
      infix: op.value,
    };
  }
  return { kind: 'Expr', text: p.text(start), term, negated: true, with: [] };
}

function parseNot(p, start) {
  if (p.at('{')) {
    // `not { … }` is an explicit body where the braces hold one; a set or object term (`not {1, 2}`) is no body,
    // its closing brace leaving the body's own unclosed, so that reading falls back to the expression.
    const mark = p.mark();
    try {
      p.next();
      const body = p.parseBody('}');
      // The body rides in the core's body-carrying literal shape (`And` of the body and nothing), the shape the
      // compiler's resolution and checks descend into; `negated` and the intercept below give it Not's meaning.
      return { kind: 'And', text: p.text(start), left: body, right: [], negated: true, with: [] };
    } catch (err) {
      if (err?.code !== 'rego_parse_error') throw err;
      p.reset(mark);
    }
  }
  return parseNegatedExpr(p, start);
}

defineSyntax('literal', 'not', parseNot);

// The envs of what `literal` negates: its body, or itself with the negation stripped.
function innerEnvs(literal, env) {
  if (literal.kind === 'And') return evalBody([...literal.left, ...literal.right], env);
  return evalLiteral({ ...literal, negated: false }, env);
}

function* evalNot(literal, env) {
  const it = innerEnvs(literal, env)[Symbol.iterator]();
  const holds = !it.next().done;
  it.return?.();
  if (!holds) yield env;
}

defineNode('Not', evalNot);
intercept('literal', 'Not', (literal, env) => evalNot(literal, env));
