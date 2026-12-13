// L034-rule-conflicts: Rule conflicts at compile time (DESIGN.md "Compile stages"): rule kinds mixed on one
// path, several defaults, arities that differ. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0's checkRuleConflicts reports every one of these the same way, a rego_type_error
// `conflicting rules <path> found`: a rule declared both single-value and multi-value, a function declared
// twice with a different number of arguments, more than one default for one rule, a default beside a
// partial set or object. The modules stage (L004) already refuses the mixed kinds it can see while it
// builds the tree; this stage, registered in its own place in STAGES, is the whole check: it re-reads
// every rule set in the order the modules stage reads them (modules in file-name order, then source
// order) and reports the first conflicting set. A rule defined twice by `:=` is no conflict here: OPA
// raises nothing for it at compile time, and it conflicts at evaluation (eval_conflict_error).

import { CODES, RegoError } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { compareStrings } from '../core/value.js';
import { dotted, ruleSetsInOrder } from './modules/safety.js';

// The path a conflict is reported at: the rule set's path, with an object rule's key variable named
// after it (`data.test.p[k]`), as the modules stage writes it.
function conflictPath(rs) {
  let text = dotted(rs.path);
  if (rs.kinds.has('object')) {
    for (const rule of [...rs.rules, ...rs.defaults]) {
      const seg = rule.ref.path.find((s) => s.kind === 'Var');
      if (seg !== undefined) {
        text += `[${seg.name}]`;
        break;
      }
    }
  }
  return text;
}

// Whether one rule set conflicts with itself: kinds mixed on its path, a default beside a kind that
// takes no default (a partial set, a partial object, a ref rule), several defaults, or function
// definitions (the default among them) whose arities differ.
function conflicts(rs) {
  const kinds = rs.kinds;
  if (kinds.size > 1) return true;
  if (rs.defaults.length > 1) return true;
  if (rs.defaults.length === 1 && ![...kinds].every((k) => k === 'complete' || k === 'function')) {
    return true;
  }
  const arities = new Set();
  for (const rule of [...rs.rules, ...rs.defaults]) {
    if (rule.kind === 'function' && rule.args !== null) arities.add(rule.args.length);
  }
  return arities.size > 1;
}

/** checkRuleConflicts(program): the `conflicts` stage: the first conflicting rule set reported. */
export function checkRuleConflicts(program) {
  if (!program.tree) return;
  const ordered = program.modules
    .map((mod, idx) => ({ mod, name: `module-${idx}.rego` }))
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((entry) => entry.mod);
  for (const { node } of ruleSetsInOrder(ordered, program.tree)) {
    const rs = node.rules;
    if (conflicts(rs)) {
      throw new RegoError([
        { code: CODES.type, message: `conflicting rules ${conflictPath(rs)} found` },
      ]);
    }
  }
}

defineStage('conflicts', checkRuleConflicts);
