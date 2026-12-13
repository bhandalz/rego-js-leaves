// L019-virtual-docs: Virtual documents: a ref that stops above rules (a package as an object), variables in refs
// over the rule tree, dynamic dispatch (DESIGN.md "Rules and documents").
//
// The extent of a rule-tree node is an object of every child's document: a child rule's value, a child package's
// extent, recursively; a child that is undefined, and a function, contribute nothing, so an empty package is {}
// and a package of one function is {} too. The evaluation core walks a ground ref segment by segment and asks
// for the extent where the ref ends; a variable segment over a flat package iterates that extent likewise. What
// it does not do is iterate a variable over a node whose children are themselves packages, or over a node the
// base document also stands under: there it answers from the base document alone, or not at all. That is the
// dynamic dispatch this leaf adds: `data.a[k]`, `data[k]`, `data.a[k].p` bind k to every key of the node's
// document, the extent merged over the base document at that path, and the rest of the ref walks on in the
// value so bound, as it walks any value.

import { writtenKey } from '../compiler/modules.js';
import { intercept } from '../core/eval.js';
import { defineHook } from '../core/registry.js';
import { objectOf } from '../core/value.js';
import { baseStep, valueStep, walkWithStep } from './eval/lookup.js';
import { extentOf, mergeDocs, nodeDocument } from './eval/rules.js';

/** The extent of `node`: an object of every child's document that is defined (DESIGN.md "Documents"). */
export function extent(node, ctx) {
  const pairs = [];
  for (const child of node.children.values()) {
    const value = nodeDocument(child, ctx);
    if (value !== undefined) pairs.push([child.key, value]);
  }
  return objectOf(pairs);
}

defineHook('extent', extent);

// The ground value of a ref segment that needs no evaluation, or undefined when it does: a scalar, or a
// variable already bound. A segment of any other shape is the core's to evaluate.
function groundSegment(seg, env) {
  if (seg.kind === 'Scalar') return seg.value;
  if (seg.kind === 'Var' && env.isBound(seg.name)) return env.lookup(seg.name);
  return undefined;
}

// The tree node and base document a ground prefix of `path` reaches, or null when a segment of the prefix
// is not ground or the tree has no node there (the core walks the base document then).
function nodeAtPrefix(path, upto, env) {
  let node = env.ctx.program.tree;
  let base = env.ctx.data;
  for (let i = 0; i < upto; i += 1) {
    const key = groundSegment(path[i], env);
    if (key === undefined) return null;
    node = node.children.get(writtenKey(key));
    if (node === undefined) return null;
    base = base !== undefined ? baseStep(base, key) : undefined;
  }
  return { node, base };
}

// Whether iterating a variable over `node` is this leaf's work: the node holds no rules of its own and has
// children, and either a child is itself a package (the core iterates nothing there) or the base document
// stands under the node too (the core iterates the base document alone). A flat package with no base under
// it the core already iterates by its extent.
function dispatchNode(node, base) {
  if (node.rules !== null || node.children.size === 0) return false;
  if (base !== undefined) return true;
  for (const child of node.children.values()) {
    if (child.rules === null && child.children.size > 0) return true;
  }
  return false;
}

// A data ref whose first unbound variable segment stands over a dispatch node: the variable binds to every
// key of the node's document and the rest of the ref walks on in each value. Every other ref is the core's.
function* evalVirtualRef(ref, env, next) {
  if (ref.head.kind !== 'Var' || ref.head.name !== 'data' || env.isBound('data')) {
    yield* next();
    return;
  }
  const at = ref.path.findIndex((seg) => seg.kind === 'Var' && !env.isBound(seg.name));
  if (at === -1) {
    yield* next();
    return;
  }
  const reached = nodeAtPrefix(ref.path, at, env);
  if (reached === null || !dispatchNode(reached.node, reached.base)) {
    yield* next();
    return;
  }
  const doc = reached.base !== undefined
    ? mergeDocs(reached.base, reached.node, env.ctx)
    : extentOf(reached.node, env.ctx);
  yield* walkWithStep(doc, ref.path, at, env, valueStep);
}

intercept('node', 'Ref', evalVirtualRef);
