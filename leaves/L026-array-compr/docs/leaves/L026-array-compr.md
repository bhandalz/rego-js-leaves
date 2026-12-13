# L026-array-compr

Array comprehensions `[t | body]` (weight 2, parents L014-collections + L012-assign).

- Syntax: registered as comprehension `array`; called with the head term read and the `|` consumed, reads the body
  up to `]`. An empty body (`[x | ]`) is a parse error, as in OPA. `[1 | 2, 3]` stays a list whose first element
  is the `|` operator (the collections parser's fallback), not a comprehension.
- Node `ArrayCompr` (`term`, `body`): the body runs under the captured env — variables bound around the
  comprehension are seen by plain lookup, and nothing the body binds escapes; the array is yielded once under the
  env the comprehension was given.
- For every way the body holds, the head term is evaluated under that way's bindings and appended in body order,
  duplicates kept. A way whose head term is undefined contributes no element; a body that never holds gives `[]`.

Known ancestor limit (shared with the sibling comprehensions): the head term must be operator-free (L014's
leading-element rule), so `[v + 1 | …]` does not parse; write `[w | w := v + 1; …]`.
