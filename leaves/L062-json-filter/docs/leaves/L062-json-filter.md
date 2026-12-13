# L062-json-filter

`json.filter(x, paths)` keeps only the parts of object `x` named by `paths`, a set or array of
`"a/b/c"` strings (split on `/`) or key arrays (`["a", "b", "c"]`, segments any value). The
paths merge into one tree (`src/builtins/json-filter.js`): a path that ends keeps its whole
subtree, so `{"a", "a/b"}` keeps all of `a`; a path continuing into a missing key, a scalar,
or past an array's end keeps nothing there. Arrays keep the selected indices (numeric string
or number segments) in order, compacted. Operand errors are OPA's: operand 1 must be an
object, operand 2 an array or set of strings/arrays.
