// L023-in: Membership: `x in xs` and `k, v in xs` over arrays, objects, sets and other values
// (DESIGN.md "The parser" and "Evaluation"). Both are the specials internal.member_2 and
// internal.member_3, read by the `infix` table's `in` entry: after an `in`, and after a comma
// where a comma may stand (a literal's first term, a parenthesised term), where it reads
// `v in xs` or answers null when no `in` follows.
//
// A membership whose member side is ground answers a boolean, false over a value that is no
// collection too (`x := 1 in "foo"` binds false); as a literal it then simply does not hold.
// A member side with unbound variables iterates the collection instead, binding them by
// matching each element (member_2) or each key/value pair (member_3: an array's index, an
// object's key, a set's element as its own key), and answers true for every match; over a
// non-collection, or with no match, it is undefined. Objects and sets iterate in compare()
// order, arrays in index order, duplicates included, as OPA's do.

import { evaluate, intercept, match } from '../core/eval.js';
import { defineSpecial, defineSyntax } from '../core/registry.js';
import { provideChecks, spelling } from '../core/respell.js';
import { entriesOf } from '../core/rule-values.js';
import { INFIX } from '../core/syntax.js';
import { equal, holds, isArray, isNumber, isObject, isSet } from '../core/value.js';
import * as calls from '../compiler/modules/calls.js';
import * as refs from '../compiler/modules/refs.js';
import * as safety from '../compiler/modules/safety.js';

const POWER = INFIX.in.power + 1;

const builtinRef = (name) => ({ kind: 'Ref', text: name, head: { kind: 'Var', name, text: name }, path: [] });

const memberCall = (name, args, text) => ({
  kind: 'Call', text, fn: builtinRef(name), args, target: null, infix: 'in',
});

// The `infix` entry: `left in xs`, or, handed the comma after `left`, `left, v in xs` (null
// when no `in` follows the second term, and the core backs out). A membership so read may
// itself be the member of a following `in` (`1, 2 in [2] in [false, true]`), as OPA's
// left-associative nesting reads it; a plain `x in xs in ys` chains in the core's term loop.
function parseIn(p, left, tok) {
  if (tok.value !== ',') {
    const right = p.parseTerm(POWER);
    return memberCall('internal.member_2', [left, right], `${left.text} in ${right.text}`);
  }
  const second = p.parseTerm(POWER);
  if (!p.at('in')) return null;
  p.next();
  const right = p.parseTerm(POWER);
  let node = memberCall(
    'internal.member_3', [left, second, right], `${left.text}, ${second.text} in ${right.text}`,
  );
  while (p.at('in')) {
    p.next();
    const outer = p.parseTerm(POWER);
    node = memberCall('internal.member_2', [node, outer], `${node.text} in ${outer.text}`);
  }
  return node;
}

defineSyntax('infix', 'in', parseIn);

// Whether `term` is a pattern still open under `env`: an unbound variable, or an array or
// object holding one where a pattern may stand (an object's keys are not such a place).
function isOpen(term, env) {
  if (term.kind === 'Var') return !env.isBound(term.name);
  if (term.kind === 'ArrayTerm') return term.items.some((item) => isOpen(item, env));
  if (term.kind === 'ObjectTerm') return term.entries.some(([, value]) => isOpen(value, env));
  return false;
}

const isCollection = (xs) => isArray(xs) || isObject(xs) || isSet(xs);

// The [value, env] pairs of the membership `call`: a boolean for a ground member side, true
// for every element or pair an open member side matches. An extra last argument is an output
// the boolean is matched against, as for any builtin.
function* memberValues(call, env) {
  const arity = call.target.name === 'internal.member_3' ? 3 : 2;
  if (call.args.length !== arity && call.args.length !== arity + 1) return;
  const output = call.args.length === arity + 1 ? call.args[arity] : null;
  const emit = function* (value, e) {
    if (output === null) yield [value, e];
    else for (const bound of match(output, value, e)) yield [true, bound];
  };
  if (arity === 2) {
    const [member, domain] = call.args;
    if (isOpen(member, env)) {
      for (const [xs, e] of evaluate(domain, env)) {
        if (!isCollection(xs)) continue;
        for (const [, value] of entriesOf(xs)) {
          for (const bound of match(member, value, e)) yield* emit(true, bound);
        }
      }
    } else {
      for (const [x, e1] of evaluate(member, env)) {
        for (const [xs, e2] of evaluate(domain, e1)) {
          yield* emit(isCollection(xs) && entriesOf(xs).some(([, value]) => equal(value, x)), e2);
        }
      }
    }
    return;
  }
  const [key, member, domain] = call.args;
  if (isOpen(key, env) || isOpen(member, env)) {
    for (const [xs, e] of evaluate(domain, env)) {
      if (!isCollection(xs)) continue;
      for (const [k, value] of entriesOf(xs)) {
        for (const e1 of match(key, k, e)) {
          for (const bound of match(member, value, e1)) yield* emit(true, bound);
        }
      }
    }
  } else {
    for (const [k, e1] of evaluate(key, env)) {
      for (const [x, e2] of evaluate(member, e1)) {
        for (const [xs, e3] of evaluate(domain, e2)) {
          const found = isCollection(xs)
            && entriesOf(xs).some(([ek, value]) => equal(ek, k) && equal(value, x));
          yield* emit(found, e3);
        }
      }
    }
  }
}

// The envs under which the membership holds, which is what a special answers.
function* memberEnvs(call, env) {
  for (const [value, e] of memberValues(call, env)) if (holds(value)) yield e;
}

defineSpecial('internal.member_2', memberEnvs);
defineSpecial('internal.member_3', memberEnvs);

const isMember = (term) => term?.kind === 'Call' && term.target?.kind === 'builtin'
  && (term.target.name === 'internal.member_2' || term.target.name === 'internal.member_3');

// The core this leaf lands over answers membership itself as a simple builtin of evaluated
// arguments, which binds nothing and calls every object pair absent; the leaf's membership
// stands in front of it, as a term (its boolean) and as a literal (the envs it holds under).
intercept('node', 'Call', (call, env, next) => (isMember(call) ? memberValues(call, env) : next()));
intercept('literal', 'Expr', (literal, env, next) => (
  isMember(literal.term) ? memberEnvs(literal.term, env) : next()));

// Safety: the compile's own check does not know membership binds its member side, so a
// program it refuses for that is asked again over a copy where each membership is spelled
// `type_name(xs, <member side>)`, a call whose output argument the check reads as produced by
// the domain it first requires (core/respell.js). Nothing binds inside `not`, which the
// check already reads so, and a domain variable nothing else binds stays unsafe.
function spelled(call) {
  const arity = call.target.name === 'internal.member_3' ? 3 : 2;
  const domain = call.args[arity - 1];
  const memberSide = [...call.args.slice(0, arity - 1), ...call.args.slice(arity)];
  const pattern = memberSide.length === 1
    ? memberSide[0]
    : { kind: 'ArrayTerm', text: call.text, items: memberSide };
  return {
    kind: 'Call',
    text: call.text,
    fn: builtinRef('type_name'),
    args: [domain, pattern],
    target: { kind: 'builtin', name: 'type_name' },
    infix: null,
  };
}

function spellValue(value) {
  if (Array.isArray(value)) return value.map(spellValue);
  if (value === null || typeof value !== 'object' || isNumber(value) || isObject(value) || isSet(value)) {
    return value;
  }
  const copy = Object.fromEntries(Object.entries(value).map(([field, inner]) => [field, spellValue(inner)]));
  return isMember(copy) ? spelled(copy) : copy;
}

spelling((program) => {
  program.modules = spellValue(program.modules);
  program.query = spellValue(program.query);
});
provideChecks(safety.checkUnsafe, (modules, tree, query, errors) => calls.checkCalls(modules, tree, query, errors, 'kinds'), refs.checkRefs);

export { memberValues };
