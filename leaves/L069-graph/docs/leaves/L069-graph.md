# L069-graph

`graph.reachable(graph, initial)` and `graph.reachable_paths(graph, initial)`, OPA v1.23.0 semantics
(topdown/graph.go).

- The graph is an object: its keys are the vertices, each value the vertex's neighbours as an array or a
  set. A value of any other type is malformed and counts as no neighbours — `{"a": null}` still has the
  vertex `"a"`, and malformed adjacency never errors.
- The initial operand is an array or a set of vertices. Only keys of the graph are vertices: an initial
  vertex absent from the graph contributes nothing (`graph.reachable({}, {"a"})` is the empty set), and a
  neighbour that is not a key is never entered.
- Vertices may be any value and are matched by value equality.
- `graph.reachable` returns the set of vertices reachable from the initial vertices, themselves included.
- `graph.reachable_paths` returns the set of maximal simple paths from an initial vertex: a path extends
  through every neighbour that is a vertex not already on the path, and a path that cannot extend (a
  terminal vertex, or one whose neighbours are all on the path, as in a cycle or a self-loop) is a result.
  No path prunes another, so a vertex shared by two routes appears on both
  (reachable_paths/shared_ancestor). Duplicate initial vertices and duplicate neighbours change nothing.
- Operand refusals, graph checked first: `graph.reachable: operand 1 must be object but got <type>` and
  `operand 2 must be one of {array, set} but got <type>` (likewise `graph.reachable_paths`), code
  `eval_type_error`; non-strict evaluation leaves the call undefined.
