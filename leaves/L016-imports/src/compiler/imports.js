// L016-imports: Imports (DESIGN.md "Compile stages"): the `imports` stage, first of the pipeline. Each module's
// imports are checked and every use of an imported name in that module is rewritten to the ref it imports, so the
// modules stage and the evaluator only ever see `data.…` and `input.…` refs. An import's name is its alias, or
// the last segment of its path; the name shadows a rule of the same name in the module's package (the import wins,
// as in OPA), and a local of that name shadows the import. The no-op imports (`rego.v1`, `rego.v2`,
// `future.keywords`, `future.keywords.<keyword>`) introduce no name; anything else under `future` or `rego`, a
// name that shadows `data` or `input`, and a second import of a name already imported are compile errors in
// OPA's words.

import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';

const FUTURE_KEYWORDS = ['and', 'contains', 'every', 'if', 'in', 'not', 'or'];

const segStrings = (imp) => imp.path.path.map((s) => (s.kind === 'Scalar' && typeof s.value === 'string' ? s.value : null));

function checkNoop(imp, errors, seen) {
  const head = imp.path.head.name;
  const segs = segStrings(imp);
  const valid = head === 'rego'
    ? segs.length === 1 && (segs[0] === 'v1' || segs[0] === 'v2')
    : segs[0] === 'keywords' && (segs.length === 1 || (segs.length === 2 && FUTURE_KEYWORDS.includes(segs[1])));
  if (!valid) {
    const choices = head === 'rego'
      ? '{rego.v1, rego.v2}'
      : `{future.keywords, ${FUTURE_KEYWORDS.map((k) => `future.keywords.${k}`).join(', ')}}`;
    errors.push({
      code: CODES.compile,
      message: `unexpected import path, must be one of: ${choices}, got: ${imp.path.text}`,
    });
    return;
  }
  const key = `${head}.${segs.join('.')}`;
  const first = seen.get(key);
  if (first !== undefined) {
    errors.push({ code: CODES.compile, message: `import must not shadow ${first.text}` });
  } else {
    seen.set(key, imp);
  }
}

// The alias map of one module, name -> import path ref, with every import error pushed onto `errors`.
function moduleAliases(mod, errors) {
  const aliases = new Map();
  const named = new Map();
  const noop = new Map();
  for (const imp of mod.imports ?? []) {
    const head = imp.path.head.name;
    if (head === 'future' || head === 'rego') {
      checkNoop(imp, errors, noop);
      continue;
    }
    if (imp.path.path.some((s) => s.kind !== 'Scalar')) {
      errors.push({ code: CODES.compile, message: `unexpected import path, got: ${imp.path.text}` });
      continue;
    }
    const last = imp.path.path[imp.path.path.length - 1];
    const name = imp.alias ?? (last === undefined ? head : typeof last.value === 'string' ? last.value : null);
    if (name === null) continue; // a ground non-string tail without an alias imports no name
    if (name === 'data' || name === 'input') {
      errors.push({ code: CODES.compile, message: `import must not shadow ${name}` });
      continue;
    }
    const first = named.get(name);
    if (first !== undefined) {
      errors.push({ code: CODES.compile, message: `import must not shadow ${first.text}` });
      continue;
    }
    named.set(name, imp);
    aliases.set(name, imp.path);
  }
  return aliases;
}

// Names a term pattern binds: the variables of an assignment's left side, a `some … in` key/value, an argument.
function collectBound(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.kind === 'Var') out.add(node.name);
  else if (node.kind === 'ArrayTerm' || node.kind === 'SetTerm') {
    for (const item of node.items) collectBound(item, out);
  } else if (node.kind === 'ObjectTerm') {
    for (const [, v] of node.entries) collectBound(v, out);
  }
}

// Names a body declares at its own level (`:=`, `some`, `some … in`, `every`): they shadow an import of the
// same name throughout the body, as the modules stage's own resolution reads them.
function collectBodyLocals(body, out) {
  for (const lit of body) {
    if (lit.kind === 'Expr' && lit.term.kind === 'Call' && lit.term.infix === ':=') {
      collectBound(lit.term.args[0], out);
    } else if (lit.kind === 'Some') {
      for (const v of lit.vars) out.add(v.name);
    } else if (lit.kind === 'SomeIn' || lit.kind === 'Every') {
      if (lit.key) collectBound(lit.key, out);
      collectBound(lit.value, out);
    }
  }
}

function aliasRef(path, extraPath, text) {
  return {
    kind: 'Ref',
    text,
    head: { kind: 'Var', name: path.head.name, text: path.head.name },
    path: [...path.path, ...extraPath],
  };
}

function rewriteTerm(node, aliases, locals) {
  if (!node || typeof node !== 'object') return node;
  switch (node.kind) {
    case 'Scalar':
      return node;
    case 'Var': {
      const path = locals.has(node.name) ? undefined : aliases.get(node.name);
      return path === undefined ? node : aliasRef(path, [], node.text);
    }
    case 'Ref': {
      const path = node.path.map((s) => rewriteTerm(s, aliases, locals));
      if (node.head.kind === 'Var' && !locals.has(node.head.name)) {
        const imported = aliases.get(node.head.name);
        if (imported !== undefined) return aliasRef(imported, path, node.text);
      }
      return { ...node, head: rewriteTerm(node.head, aliases, locals), path };
    }
    case 'Call':
      return {
        ...node,
        fn: rewriteTerm(node.fn, aliases, locals),
        args: node.args.map((a) => rewriteTerm(a, aliases, locals)),
      };
    case 'ArrayTerm':
    case 'SetTerm':
      return { ...node, items: node.items.map((x) => rewriteTerm(x, aliases, locals)) };
    case 'ObjectTerm':
      return {
        ...node,
        entries: node.entries.map(([k, v]) => [rewriteTerm(k, aliases, locals), rewriteTerm(v, aliases, locals)]),
      };
    case 'ArrayCompr':
    case 'SetCompr':
    case 'ObjectCompr': {
      const inner = new Set(locals);
      collectBodyLocals(node.body, inner);
      const body = rewriteBody(node.body, aliases, inner);
      if (node.kind === 'ObjectCompr') {
        return {
          ...node,
          key: rewriteTerm(node.key, aliases, inner),
          value: rewriteTerm(node.value, aliases, inner),
          body,
        };
      }
      return { ...node, term: rewriteTerm(node.term, aliases, inner), body };
    }
    case 'Template':
      return { ...node, parts: node.parts.map((p) => (typeof p === 'string' ? p : rewriteTerm(p, aliases, locals))) };
    default:
      return node;
  }
}

function rewriteLiteral(lit, aliases, locals) {
  const withMods = (lit.with ?? []).map((m) => ({
    target: rewriteTerm(m.target, aliases, locals),
    value: rewriteTerm(m.value, aliases, locals),
  }));
  switch (lit.kind) {
    case 'Expr':
      return { ...lit, term: rewriteTerm(lit.term, aliases, locals), with: withMods };
    case 'SomeIn':
      return { ...lit, domain: rewriteTerm(lit.domain, aliases, locals), with: withMods };
    case 'Every': {
      const inner = new Set(locals);
      if (lit.key) collectBound(lit.key, inner);
      collectBound(lit.value, inner);
      collectBodyLocals(lit.body, inner);
      return {
        ...lit,
        domain: rewriteTerm(lit.domain, aliases, locals),
        body: rewriteBody(lit.body, aliases, inner),
        with: withMods,
      };
    }
    case 'And':
    case 'Or': {
      const leftLocals = new Set(locals);
      collectBodyLocals(lit.left, leftLocals);
      const rightLocals = new Set(locals);
      collectBodyLocals(lit.right, rightLocals);
      return {
        ...lit,
        left: rewriteBody(lit.left, aliases, leftLocals),
        right: rewriteBody(lit.right, aliases, rightLocals),
        with: withMods,
      };
    }
    default:
      return { ...lit, with: withMods };
  }
}

function rewriteBody(body, aliases, locals) {
  return body.map((lit) => rewriteLiteral(lit, aliases, locals));
}

function rewriteRule(rule, aliases) {
  const locals = new Set();
  if (rule.args) for (const a of rule.args) collectBound(a, locals);
  collectBodyLocals(rule.body, locals);
  // The head's name is the rule's own, never an import's; its path segments are terms and resolve.
  rule.ref = { ...rule.ref, path: rule.ref.path.map((s) => rewriteTerm(s, aliases, locals)) };
  if (rule.key) rule.key = rewriteTerm(rule.key, aliases, locals);
  if (rule.value) rule.value = rewriteTerm(rule.value, aliases, locals);
  rule.body = rewriteBody(rule.body, aliases, locals);
  if (rule.else) rewriteRule(rule.else, aliases);
}

/** resolveImports(program): the `imports` stage: every alias resolved to its ref, the import errors. */
export function resolveImports(program) {
  const errors = [];
  const perModule = program.modules.map((mod) => moduleAliases(mod, errors));
  if (errors.length > 0) throw compileErrors(errors);
  program.modules.forEach((mod, i) => {
    const aliases = perModule[i];
    if (aliases.size === 0) return;
    for (const rule of mod.rules) rewriteRule(rule, aliases);
  });
}

defineStage('imports', resolveImports);
