# L063-json-remove

`json.remove(object, paths)` per OPA v1.23.0 (`builtinJSONRemove`).

- Paths: a set or array whose elements are string paths (`"a/b/c"`, split on `/`)
  or arrays of segments of any value. All paths merge into one tree; a path that
  ends removes its whole subtree, so `{"a", "a/b"}` removes `"a"`.
- Objects drop named keys (segments matched by value equality, so `[1]` names
  the number key `1`, not `"1"`) and recurse into the rest.
- Arrays drop named indices — a number segment or its decimal string spelling
  (`0` or `"0"`; both spellings' subtrees merge) — and compact.
- Sets drop or recurse into named elements (the element is its own key).
- A path into a missing key, a scalar, or past an array's end removes nothing.
  An empty path (`[]`) removes the whole object, yielding `{}`.
- Operand refusals in OPA's words: `json.remove: operand 1 must be object but
  got <type>`; `operand 2 must be one of {set, array} but got <type>`; a bad
  path element: `operand 2 must be one of {set, array} containing string paths
  or array of path segments but got <type>`. Strictness is the evaluator's.
- The input is never mutated; untouched subtrees are shared.
