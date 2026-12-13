// L069-graph: graph.reachable, graph.reachable_paths. Its row is in DESIGN.md "Leaves".
//
// OPA v1.23.0 (topdown/graph.go): the graph operand is an object whose keys are the vertices and whose
// values are each vertex's neighbours as an array or a set; a value of any other type is malformed and
// counts as no neighbours (the reachable/malformed cases: {"a": null} still has vertex "a"). The initial
// operand is an array or a set of vertices. Only keys of the graph are vertices at all: an initial vertex
// absent from the graph contributes nothing (reachable/empty: graph {} from {"a"} is the empty set), and
// a neighbour that is not a key is never entered. Vertices are values, matched by value equality.
//
// graph.reachable is the set of vertices reachable from the initial vertices, the initial vertices
// themselves included. graph.reachable_paths is the set of maximal simple paths from an initial vertex:
// a path is extended through every neighbour that is a vertex not already on the path, and a path that
// cannot be extended (a terminal vertex, or one whose neighbours are all already on the path, as in a
// cycle) is one of the results. Paths are not pruned by other paths: a vertex shared by two routes
// appears on both (reachable_paths/shared_ancestor).
//
// Operand refusals are OPA's: operand 1 must be object, operand 2 one of {array, set}; the graph is
// checked first. Malformed adjacency values never error.

import { operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray, isSet, keyOf, setOf } from '../core/value.js';

/** The graph as a Map from keyOf(vertex) to [vertex, neighbours], neighbours deduplicated by value. */
function readGraph(name, graph, initial) {
  operandOf(name, 1, graph, 'object');
  operandOf(name, 2, initial, 'array', 'set');
  const vertices = new Map();
  for (const [vertex, value] of graph.entries()) {
    const neighbours = [];
    if (isArray(value) || isSet(value)) {
      const seen = new Set();
      for (const neighbour of value) {
        const id = keyOf(neighbour);
        if (!seen.has(id)) {
          seen.add(id);
          neighbours.push(neighbour);
        }
      }
    }
    vertices.set(keyOf(vertex), [vertex, neighbours]);
  }
  const starts = [];
  const seen = new Set();
  for (const vertex of initial) {
    const id = keyOf(vertex);
    if (vertices.has(id) && !seen.has(id)) {
      seen.add(id);
      starts.push(id);
    }
  }
  return { vertices, starts };
}

function reachable(name, [graph, initial]) {
  const { vertices, starts } = readGraph(name, graph, initial);
  const visited = new Set();
  const queue = [...starts];
  for (let head = 0; head < queue.length; head += 1) {
    const id = queue[head];
    if (visited.has(id)) continue;
    visited.add(id);
    for (const neighbour of vertices.get(id)[1]) {
      const next = keyOf(neighbour);
      if (vertices.has(next) && !visited.has(next)) queue.push(next);
    }
  }
  return setOf([...visited].map((id) => vertices.get(id)[0]));
}

function reachablePaths(name, [graph, initial]) {
  const { vertices, starts } = readGraph(name, graph, initial);
  const paths = [];
  // Iterative DFS over one mutable path, backtracked on the way up; a frame is one vertex of the path
  // and the next neighbour of it to try.
  for (const start of starts) {
    const path = [start];
    const onPath = new Set([start]);
    const stack = [{ next: 0, extended: false }];
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const neighbours = vertices.get(path[path.length - 1])[1];
      let descended = false;
      while (frame.next < neighbours.length) {
        const next = keyOf(neighbours[frame.next]);
        frame.next += 1;
        if (vertices.has(next) && !onPath.has(next)) {
          frame.extended = true;
          path.push(next);
          onPath.add(next);
          stack.push({ next: 0, extended: false });
          descended = true;
          break;
        }
      }
      if (!descended) {
        if (!frame.extended) paths.push(arrayOf(path.map((id) => vertices.get(id)[0])));
        onPath.delete(path.pop());
        stack.pop();
      }
    }
  }
  return setOf(paths);
}

defineBuiltin('graph.reachable', { fn: (args) => reachable('graph.reachable', args) });
defineBuiltin('graph.reachable_paths', { fn: (args) => reachablePaths('graph.reachable_paths', args) });
