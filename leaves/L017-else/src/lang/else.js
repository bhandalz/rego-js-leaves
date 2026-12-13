// L017-else: `else` chains on complete rules and functions (DESIGN.md "Rules and documents").
//
// A chain is tried branch by branch, in source order: the first branch whose body holds and
// whose head value is defined gives the definition's values (every value that branch gives,
// so two different ones are the caller's conflict error); a branch whose body does not hold,
// or whose head is undefined under every answer of its body, falls through to the next. No
// branch answering is undefined. A head value of `false` is a value like any other: it does
// not fall through. A builtin's error inside a branch is set aside as the complete leaf sets
// it aside (fatal only under strict), and the branch answers with what it gave before it.
//
// Functions reach the chain through core/definitions.js, which has already found the base
// rule undefined and asks this leaf's `values(rule, env, args, accepts)` for the rest. The
// complete leaf follows only the first `else` itself, so a complete rule's whole chain is
// rewritten after the stages into one synthetic body literal that walks the chain and binds
// the value it gives; the complete leaf then collects those values as it collects any
// definition's, conflict error included.

import { afterStages } from '../core/compile.js';
import { CODES, RegoError } from '../core/errors.js';
import { evalBody, evaluate } from '../core/eval.js';
import { defineNode, defineRule } from '../core/registry.js';

const isBuiltinError = (err) => err instanceof RegoError
  && (err.code === CODES.evalType || err.code === CODES.evalBuiltin);

// The [value, branch] pairs one branch gives under `env`: its body run from there, its head
// read under every answer (`true` for a branch with no head value written).
function* branchValues(branch, env) {
  try {
    for (const e of evalBody(branch.body, env)) {
      if (branch.value === null) yield [true, branch];
      else {
        try {
          for (const [value] of evaluate(branch.value, e)) yield [value, branch];
        } catch (err) {
          if (!isBuiltinError(err)) throw err;
          env.ctx.builtinErrors.push(err);
          if (env.ctx.strict) throw err;
        }
      }
    }
  } catch (err) {
    if (!isBuiltinError(err)) throw err;
    env.ctx.builtinErrors.push(err);
    if (env.ctx.strict) throw err;
  }
}

// The [value, branch] pairs of the first branch of `branches` that gives an accepted value.
function* chainEntries(branches, env, accepts) {
  for (const branch of branches) {
    let answered = false;
    for (const pair of branchValues(branch, env)) {
      if (!accepts(pair[0])) continue;
      answered = true;
      yield pair;
    }
    if (answered) return;
  }
}

const branchesOf = (rule) => {
  const branches = [];
  for (let branch = rule.else; branch !== null; branch = branch.else) branches.push(branch);
  return branches;
};

// values(rule, env, args, accepts): the values of `rule`'s else chain under `env`, the base
// rule having given none. A value `accepts` refuses counts as not given, so a branch giving
// only refused values falls through like an undefined one.
function* values(rule, env, args = null, accepts = () => true) {
  for (const [value] of chainEntries(branchesOf(rule), env, accepts)) yield value;
}

// entries(rule, env, args): the same, each value with the branch that gave it.
function* entries(rule, env) {
  yield* chainEntries(branchesOf(rule), env, () => true);
}

defineRule('else', { values, entries });

// A complete rule's chain, base branch first, as one body literal: each value the chain
// gives binds the literal's variable in the env it yields, so the complete leaf reads the
// value back as the rule's head.
defineNode('ElseChain', function* elseChain(literal, env) {
  for (const [value] of chainEntries(literal.branches, env, () => true)) {
    yield env.bind(literal.name, value);
  }
});

let rewritten = 0;

// Rewrites every complete rule that has an else chain into the synthetic literal above. The
// rule objects are the tree's own, so the rule set sees the rewrite; the stages have already
// resolved names and renamed locals inside every branch as written.
afterStages((program) => {
  for (const mod of program.modules) {
    for (const rule of mod.rules) {
      if (rule.kind !== 'complete' || rule.else === null) continue;
      const name = `$else${rewritten}`;
      rewritten += 1;
      const branches = [{ ...rule }, ...branchesOf(rule)];
      rule.body = [{
        kind: 'ElseChain', text: rule.text, negated: false, with: [], branches, name,
      }];
      rule.value = { kind: 'Var', name, text: '' };
      rule.else = null;
    }
  }
});
