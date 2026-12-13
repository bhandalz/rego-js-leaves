// L033-recursion: rules and functions that depend on themselves (DESIGN.md "Compile stages"). The
// `recursion` stage builds the rule graph — an edge from a rule set to every rule set a data ref in
// its rules may read — and reports the first cycle that starts at a complete rule or a function, in
// OPA's words: `rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.p`, or
// `may be recursive` with the explanation when a variable segment makes an edge only possible.
// The modules stage's stopgap already reports the short cycles (a rule on itself, two rules on each
// other) before this stage runs; this stage is the whole check, cycles of every length, so a
// recursive program is refused at compile time even when the query never touches it.

import { CODES, compileErrors } from '../core/errors.js';
import { defineStage } from '../core/registry.js';
import { compareStrings, isNumber } from '../core/value.js';
import { dotted, groundPrefix, nodeAt, ruleSetsInOrder, segKey } from './modules/safety.js';

function walkTerm(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  switch (node.kind) {
    case 'Ref':
      walkTerm(node.head, visit);
      for (const s of node.path) walkTerm(s, visit);
      break;
    case 'Call':
      walkTerm(node.fn, visit);
      for (const a of node.args) walkTerm(a, visit);
      break;
    case 'ArrayTerm':
    case 'SetTerm':
      for (const item of node.items) walkTerm(item, visit);
      break;
    case 'ObjectTerm':
      for (const [k, v] of node.entries) {
        walkTerm(k, visit);
        walkTerm(v, visit);
      }
      break;
    case 'ArrayCompr':
    case 'SetCompr':
      walkTerm(node.term, visit);
      walkBody(node.body, visit);
      break;
    case 'ObjectCompr':
      walkTerm(node.key, visit);
      walkTerm(node.value, visit);
      walkBody(node.body, visit);
      break;
    case 'Template':
      for (const part of node.parts) if (typeof part !== 'string') walkTerm(part, visit);
      break;
    default:
      break;
  }
}

function walkLiteral(lit, visit) {
  switch (lit.kind) {
    case 'Expr':
      walkTerm(lit.term, visit);
      break;
    case 'SomeIn':
      if (lit.key) walkTerm(lit.key, visit);
      walkTerm(lit.value, visit);
      walkTerm(lit.domain, visit);
      break;
    case 'Every':
      if (lit.key) walkTerm(lit.key, visit);
      walkTerm(lit.value, visit);
      walkTerm(lit.domain, visit);
      walkBody(lit.body, visit);
      break;
    case 'And':
    case 'Or':
      walkBody(lit.left, visit);
      walkBody(lit.right, visit);
      break;
    default:
      break;
  }
  for (const m of lit.with ?? []) walkTerm(m.value, visit);
}

function walkBody(body, visit) {
  for (const lit of body) walkLiteral(lit, visit);
}

function walkRule(rule, visit) {
  for (const s of rule.ref.path) walkTerm(s, visit);
  if (rule.key) walkTerm(rule.key, visit);
  if (rule.value) walkTerm(rule.value, visit);
  walkBody(rule.body, visit);
  if (rule.else) walkRule(rule.else, visit);
}

function segText(v) {
  return isNumber(v) ? v.text : JSON.stringify(v);
}

// The rule sets a data ref may read: every set at or under the ref's path, and the set the ref
// extends past. A variable segment matches any one segment and makes the edge a may-be edge,
// explained as OPA explains it.
function refEdges(ref, sets, out) {
  for (const s of sets) {
    const target = s.path;
    const n = Math.min(ref.path.length, target.length);
    let may = false;
    const bindings = [];
    let matches = true;
    for (let i = 0; i < n; i++) {
      const seg = ref.path[i];
      if (seg.kind === 'Scalar') {
        if (segKey(seg.value) !== segKey(target[i])) {
          matches = false;
          break;
        }
      } else {
        may = true;
        if (seg.kind === 'Var') bindings.push(`${seg.name} is ${segText(target[i])}`);
      }
    }
    if (!matches) continue;
    const explain = may && bindings.length > 0
      ? ` (${ref.text} refers to ${dotted(target)} if ${bindings.join(' and ')})`
      : '';
    const existing = out.find((e) => e.to === s.node);
    if (existing === undefined) out.push({ to: s.node, may, explain });
    else if (existing.may && !may) {
      existing.may = false;
      existing.explain = '';
    }
  }
}

function collectEdges(rule, sets, out) {
  walkRule(rule, (node) => {
    if (node.kind !== 'Ref' || node.head.kind !== 'Var' || node.head.name !== 'data') return;
    refEdges(node, sets, out);
  });
}

// A cycle from `start` back to itself, depth-first in edge order, or null.
function findCycle(start, edgesOf) {
  const path = [start];
  const via = [];
  const onPath = new Set([start]);
  const safe = new Set();
  const frames = [{ node: start, idx: 0 }];
  while (frames.length > 0) {
    const frame = frames[frames.length - 1];
    const edges = edgesOf.get(frame.node) ?? [];
    if (frame.idx >= edges.length) {
      frames.pop();
      safe.add(frame.node);
      if (frame.node !== start) {
        path.pop();
        via.pop();
        onPath.delete(frame.node);
      }
      continue;
    }
    const edge = edges[frame.idx];
    frame.idx += 1;
    if (edge.to === start) return { cycle: [...path, start], edges: [...via, edge] };
    if (onPath.has(edge.to) || safe.has(edge.to)) continue;
    path.push(edge.to);
    via.push(edge);
    onPath.add(edge.to);
    frames.push({ node: edge.to, idx: 0 });
  }
  return null;
}

// checkRecursion(program): the `recursion` stage. Modules are taken in file-name order, as the
// modules stage took them, so the first cycle reported is the first in that order. A cycle is
// reported from a complete rule or a function on it; a cycle of partial rules alone is the
// modules stopgap's to refuse (its short cycles) and evaluation's thereafter.
export function checkRecursion(program) {
  const ordered = program.modules
    .map((mod, idx) => ({ mod, name: `module-${idx}.rego` }))
    .sort((a, b) => compareStrings(a.name, b.name))
    .map((entry) => entry.mod);
  const sets = ruleSetsInOrder(ordered, program.tree);
  const byNode = new Map(sets.map((s) => [s.node, s]));
  const edgesOf = new Map();
  for (const s of sets) {
    s.edges = [];
    edgesOf.set(s.node, s.edges);
  }
  for (const mod of ordered) {
    for (const rule of mod.rules) {
      const headPath = [rule.ref.head.name, ...groundPrefix(rule.ref)];
      const node = nodeAt(program.tree, [...mod.package.path.map((s) => s.value), ...headPath]);
      const set = node !== undefined ? byNode.get(node) : undefined;
      if (set === undefined) continue;
      collectEdges(rule, sets, set.edges);
    }
  }
  for (const s of sets) {
    const kind = s.node.rules?.kind;
    if (kind !== 'complete' && kind !== 'function') continue;
    const found = findCycle(s.node, edgesOf);
    if (found === null) continue;
    const mayEdge = found.edges.find((e) => e.may);
    const wording = mayEdge !== undefined ? 'may be recursive' : 'is recursive';
    const explain = mayEdge !== undefined ? mayEdge.explain : '';
    throw compileErrors([{
      code: CODES.recursion,
      message: `rule ${dotted(s.path)} ${wording}: ${found.cycle.map((n) => dotted(byNode.get(n).path)).join(' -> ')}${explain}`,
    }]);
  }
}

defineStage('recursion', checkRecursion);
