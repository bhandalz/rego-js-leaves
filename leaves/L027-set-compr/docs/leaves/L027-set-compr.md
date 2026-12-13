# L027-set-compr

Set comprehensions `{t | body}` (weight 2, parents L014-collections + L012-assign).

- Syntax: registered as comprehension `set`; called with the head term read and the `|` consumed, reads the body
  up to `}`. An empty body (`{x | }`) is a parse error, as in OPA; `{1 | 2}` is a comprehension whose body is the
  truthy term `2`, giving `{1}`.
- Node `SetCompr` (`term`, `body`): the body runs under the captured env — variables bound around the
  comprehension are seen by plain lookup, and nothing the body binds escapes; the set is yielded once under the
  env the comprehension was given.
- For every way the body holds, the head term is evaluated under that way's bindings and added to the set; equal
  values are one element (the first spelling stands, so `{v | v := [1.0, 1][_]}` is `{1.0}`), and a way whose
  head term is undefined contributes no element. A body that never holds gives the empty set.

Known ancestor limit (shared with the sibling comprehensions): the head term must be operator-free (L014's
leading-element rule), so `{v + 1 | …}` does not parse; write `{w | w := v + 1; …}`.
