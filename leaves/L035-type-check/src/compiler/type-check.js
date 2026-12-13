// L035-type-check: The type checker (DESIGN.md "Compile stages" and "The catalogue"). The
// `functions` stage reports a call of an undefined function; the `types` stage infers the type of
// every rule and function from its definitions, then checks every body and the query against those
// types and the catalogue's builtin declarations: arguments that cannot meet their declaration,
// unifications and equalities of types that cannot meet, and refs into a known type that cannot
// resolve, each in OPA's words. Inference runs to a fixed point, so a rule is checked against the
// types its own definitions give the rules it reads.

import { walk } from '../core/ast-walk.js';
import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { compareStrings } from '../core/value.js';
import { typeText } from '../core/types.js';
import { Checker } from './type-check/infer.js';
import { pathKey } from './type-check/refs.js';
import { ANY, objectType, scalar, setOfType, unionOf } from './type-check/types.js';

// Modules in file-name order, as OPA sorts them and the modules stage reads them.
function orderedModules(program) {
  return program.modules
    .map((mod, idx) => ({ mod, name: `module-${idx}.rego` }))
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((entry) => entry.mod);
}

function patternNames(term, out) {
  if (term.kind === 'Var') out.push(term.name);
  else if (term.kind === 'ArrayTerm' || term.kind === 'SetTerm') {
    term.items.forEach((item) => patternNames(item, out));
  } else if (term.kind === 'ObjectTerm') {
    term.entries.forEach(([, value]) => patternNames(value, out));
  }
}

// The rule set's path for `rule` in `mod`: its package, its name, and its head's ground prefix.
function rulePath(mod, rule) {
  const path = [...mod.package.path.map((seg) => seg.value), rule.ref.head.name];
  for (const seg of rule.ref.path) {
    if (seg.kind !== 'Scalar') break;
    path.push(seg.value);
  }
  return path;
}

// One definition checked: its body, then its head. Answers what it contributes to its rule set's
// type: the value type, a function's argument types as its body constrains them, a partial rule's
// key and value types.
function checkRule(checker, rule) {
  const env = new Map();
  const names = [];
  (rule.args ?? []).forEach((arg) => patternNames(arg, names));
  names.forEach((name) => env.set(name, ANY));
  checker.checkBody(rule.body, env);
  rule.ref.path.forEach((seg) => { if (seg.kind !== 'Scalar') checker.infer(seg, env); });
  const key = rule.key !== null ? checker.infer(rule.key, env) : null;
  const value = rule.value !== null ? checker.infer(rule.value, env) : scalar('boolean');
  const params = rule.args === null ? null : rule.args.map((arg) => (
    arg.kind === 'Var' ? env.get(arg.name) ?? ANY : checker.patternType(arg, env)
  ));
  const contribution = { kind: rule.kind, value, key, params, groundKey: null };
  if (rule.key?.kind === 'Scalar' && typeof rule.key.value === 'string') {
    contribution.groundKey = rule.key.value;
  }
  if (rule.else !== null) {
    const rest = checkRule(checker, rule.else);
    contribution.value = unionOf([value, rest.value]);
    if (params !== null && rest.params !== null) {
      contribution.params = params.map((p, i) => unionOf([p, rest.params[i] ?? ANY]));
    }
  }
  return contribution;
}

function aggregate(contributions) {
  const byPath = new Map();
  for (const { path, contribution } of contributions) {
    const key = pathKey(path);
    if (!byPath.has(key)) byPath.set(key, []);
    byPath.get(key).push(contribution);
  }
  const ruleTypes = new Map();
  for (const [key, list] of byPath) ruleTypes.set(key, setType(list));
  return ruleTypes;
}

function setType(list) {
  const kind = list[0].kind;
  if (kind === 'set') return { type: setOfType(unionOf(list.map((c) => c.key ?? ANY))) };
  if (kind === 'object') {
    const fields = [];
    const dynKeys = [];
    const dynValues = [];
    for (const c of list) {
      if (c.groundKey !== null) {
        const seen = fields.find((f) => f.key === c.groundKey);
        if (seen === undefined) fields.push({ key: c.groundKey, value: c.value });
        else seen.value = unionOf([seen.value, c.value]);
      } else {
        dynKeys.push(c.key ?? ANY);
        dynValues.push(c.value);
      }
    }
    const dynamic = dynKeys.length === 0 ? null
      : { key: unionOf(dynKeys), value: unionOf(dynValues) };
    return { type: objectType(fields, dynamic) };
  }
  if (kind === 'function') {
    const arity = Math.max(...list.map((c) => c.params?.length ?? 0));
    const params = Array.from({ length: arity }, (_, i) => unionOf(
      list.map((c) => c.params?.[i] ?? ANY),
    ));
    return { type: unionOf(list.map((c) => c.value)), params };
  }
  if (kind === 'complete') return { type: unionOf(list.map((c) => c.value)) };
  return { type: ANY };
}

function fingerprint(ruleTypes) {
  return [...ruleTypes.entries()].sort().map(([key, info]) => [
    key, typeText(info.type), ...(info.params ?? []).map(typeText),
  ].join(' ')).join('\n');
}

/** checkTypes(program): the `types` stage: every body and the query type-checked. */
export function checkTypes(program) {
  let ruleTypes = new Map();
  for (let pass = 0; pass < 3; pass++) {
    const errors = [];
    const checker = new Checker(program, ruleTypes, errors);
    const contributions = [];
    for (const mod of orderedModules(program)) {
      for (const rule of mod.rules) {
        contributions.push({ path: rulePath(mod, rule), contribution: checkRule(checker, rule) });
      }
    }
    checker.checkBody(program.query, new Map());
    const derived = aggregate(contributions);
    if (pass === 2 || (pass > 0 && fingerprint(derived) === fingerprint(ruleTypes))) {
      if (errors.length > 0) throw compileErrors(errors);
      return;
    }
    ruleTypes = derived;
  }
}

function dottedName(fn) {
  if (fn.kind !== 'Ref' || fn.head.kind !== 'Var') return null;
  const parts = [fn.head.name];
  for (const seg of fn.path) {
    if (seg.kind !== 'Scalar' || typeof seg.value !== 'string') return null;
    parts.push(seg.value);
  }
  return parts.join('.');
}

/** checkFunctions(program): the `functions` stage: every call of an undefined function reported. */
export function checkFunctions(program) {
  const locals = new Set();
  const roots = [...program.modules.flatMap((mod) => mod.rules), ...program.query];
  walk(roots, (node) => {
    const names = [];
    if (node.kind === 'Call' && (node.target?.name === 'assign' || node.target?.name === 'eq')) {
      node.args.forEach((arg) => patternNames(arg, names));
    }
    if (node.args !== undefined && node.args !== null && node.kind === 'function') {
      node.args.forEach((arg) => patternNames(arg, names));
    }
    if (node.kind === 'Some') node.vars.forEach((v) => names.push(v.name));
    if (node.kind === 'SomeIn' || node.kind === 'Every') {
      if (node.key) patternNames(node.key, names);
      patternNames(node.value, names);
    }
    names.forEach((name) => locals.add(name));
  });
  const errors = [];
  walk(roots, (node) => {
    if (node.kind !== 'Call' || node.target !== null) return;
    if (locals.has(node.fn.head?.name)) return;
    const name = dottedName(node.fn);
    if (name !== null) errors.push({ code: CODES.type, message: `undefined function ${name}` });
  });
  if (errors.length > 0) throw compileErrors(errors);
}

defineStage('functions', checkFunctions);
defineStage('types', checkTypes);
