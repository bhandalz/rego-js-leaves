// L022-some: `some x, y`: declared locals and their scope (DESIGN.md "Leaves"). The declaration itself holds
// wherever it stands: the `locals` stage (L012-assign) declares the variables, refuses a second declaration, an
// assignment of a declared variable and a declared variable nothing uses, and the modules stage keeps a declared
// name from resolving to a rule or an import of that name, so a declared local shadows both. What this leaf adds
// is the reading of the literal, its node, and the two places the core's stopgaps answer otherwise than OPA:
//
// - A root document declared in the query (`some input; input = 1`) is the local it declares, as a query's
//   `input := 1` already is; declared in a module's rule it is OPA's compile error
//   `variables must not shadow input (use a different variable name)`. The rewrite runs after the stages, and
//   the same error is raised over a later stage's refusal (recursion, safety, types, or the locals stage's own
//   unused-variable error), as OPA's rewrite of the locals runs before those checks.
// - A relation whose one side is a ref that iterates a declared variable the other side reads
//   (`foo == input.foos[foo]`) binds that variable by the ref's iteration, whichever side the ref stands on:
//   OPA's safety rewrite evaluates the ref first, so when the literal as written yields nothing the relation is
//   read the other way round.

import { rewriteChildren, walk } from '../core/ast-walk.js';
import { afterStages, onStageError } from '../core/compile.js';
import { CODES, regoError } from '../core/errors.js';
import { evaluate, intercept } from '../core/eval.js';
import { defineNode, defineSyntax, syntaxOf } from '../core/registry.js';
import { ROOT_DOCUMENTS } from '../core/syntax.js';
import { compare } from '../core/value.js';

function parseVar(p) {
  const tok = p.peek();
  if (tok.type !== 'ident') p.fail('expected variable');
  p.next();
  return { kind: 'Var', name: tok.value, text: tok.text };
}

// `some` reads its variables; when `in` follows one variable or two, the literal is L024-some-in's and is handed
// to its entry with the variables read so far. Until that leaf lands its entry throws not-implemented and the
// parser core's fallback reads the literal whole.
function parseSome(p, start) {
  const vars = [parseVar(p)];
  while (p.at(',')) {
    if (vars.length === 2) {
      const mark = p.mark();
      p.next();
      parseVar(p);
      if (p.at('in')) p.fail('unexpected token "in"');
      p.reset(mark);
    }
    p.next();
    vars.push(parseVar(p));
    if (vars.length === 2 && p.at('in')) break;
  }
  if (p.at('in')) {
    if (vars.length > 2) p.fail('unexpected token "in"');
    return syntaxOf('literal', 'some in')(p, start, vars);
  }
  return { kind: 'Some', text: p.text(start), vars, negated: false, with: [] };
}

defineSyntax('literal', 'some', parseSome);

// A declaration holds and binds nothing itself; the variables bind where the body uses them.
defineNode('Some', function* some(node, env) {
  yield [true, env];
});

// The first root document a module's `some` declares, or null.
function moduleRootDeclared(program) {
  let found = null;
  walk(program.modules, (node) => {
    if (found !== null) return false;
    if (node.kind === 'Some') {
      const root = node.vars.find((v) => ROOT_DOCUMENTS.includes(v.name));
      if (root !== undefined) found = root.name;
    }
    return undefined;
  });
  return found;
}

const shadowError = (name) => regoError(CODES.compile, `variables must not shadow ${name} (use a different variable name)`);

// OPA rewrites the locals before it checks for recursion, unsafe variables or types, and the shadow refusal is
// part of that rewrite, ahead of the locals stage's own unused-variable error too.
const LATER = new Set(['rego_unsafe_var_error', 'rego_type_error', 'rego_recursion_error']);

onStageError((name, error, program) => {
  if (name !== 'locals' && !LATER.has(error?.code)) return undefined;
  const root = moduleRootDeclared(program);
  if (root !== null) throw shadowError(root);
  return undefined;
});

const isBareRoot = (node, declared) => node.kind === 'Ref' && node.path.length === 0
  && node.head.kind === 'Var' && declared.has(node.head.name);

// `node` with each bare mention of a root document the query declared read as the variable it is. A `with`
// target still names the document; its value is rewritten. A nested body is a scope of its own: a root it
// declares is local there (and in a comprehension's head), and does not leak out.
function rewriteNode(node, declared) {
  const mods = Array.isArray(node.with) ? node.with : null;
  if (mods !== null) node.with = [];
  if (Array.isArray(node.body)) {
    const inner = new Set(declared);
    rewriteBody(node.body, inner);
    const rest = { ...node, body: [] };
    rewriteChildren(rest, (child) => rewriteChild(child, inner));
    Object.assign(node, rest, { body: node.body });
  } else if (node.kind === 'And' || node.kind === 'Or') {
    rewriteBody(node.left, new Set(declared));
    rewriteBody(node.right, new Set(declared));
  } else {
    rewriteChildren(node, (child) => rewriteChild(child, declared));
  }
  if (mods !== null) {
    node.with = mods;
    for (const mod of mods) mod.value = rewriteChild(mod.value, declared);
  }
}

function rewriteChild(child, declared) {
  if (isBareRoot(child, declared)) return { kind: 'Var', name: child.head.name, text: child.text };
  rewriteNode(child, declared);
  return child;
}

function rewriteBody(body, declared) {
  for (const literal of body) {
    if (literal.kind === 'Some') {
      for (const v of literal.vars) if (ROOT_DOCUMENTS.includes(v.name)) declared.add(v.name);
    } else if (declared.size > 0) {
      rewriteNode(literal, declared);
    }
  }
}

afterStages((program) => {
  const root = moduleRootDeclared(program);
  if (root !== null) throw shadowError(root);
  rewriteBody(program.query, new Set());
});

// A relation read the other way round when the ref side must iterate first (see the head comment).
const RELATIONS = {
  '==': (c) => c === 0,
  '!=': (c) => c !== 0,
  '<': (c) => c < 0,
  '<=': (c) => c <= 0,
  '>': (c) => c > 0,
  '>=': (c) => c >= 0,
};

function varsIn(term) {
  const out = new Set();
  walk([term], (node) => {
    if (node.kind === 'Var') out.add(node.name);
  });
  return out;
}

// The variables a ref inside `term` iterates: those under a Ref node.
function refVars(term) {
  const out = new Set();
  walk([term], (node) => {
    if (node.kind !== 'Ref') return undefined;
    walk([node], (inner) => {
      if (inner.kind === 'Var') out.add(inner.name);
    });
    return false;
  });
  return out;
}

intercept('node', 'Call', (term, env, next) => {
  if (!(term.infix in RELATIONS) || term.args.length !== 2) return next();
  const [left, right] = term.args;
  const unbound = (name) => env.lookup(name) === undefined;
  const rightIterates = [...varsIn(left)].some((name) => unbound(name) && refVars(right).has(name));
  const leftIterates = [...varsIn(right)].some((name) => unbound(name) && refVars(left).has(name));
  if (!rightIterates && !leftIterates) return next();
  return (function* relation() {
    let any = false;
    for (const e of next()) {
      any = true;
      yield e;
    }
    if (any) return;
    const [first, second] = rightIterates ? [right, left] : [left, right];
    for (const [v1, e1] of evaluate(first, env)) {
      for (const [v2, e2] of evaluate(second, e1)) {
        const c = rightIterates ? compare(v2, v1) : compare(v1, v2);
        yield [RELATIONS[term.infix](c), e2];
      }
    }
  })();
});
