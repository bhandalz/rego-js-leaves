# L018-ref-heads

General ref heads: `p.q[x].r := v`, `a.b contains x`, variables anywhere in a head.

A ref rule set sits at its head's ground prefix. Each definition whose body holds gives one
entry: the values of the remaining head segments are the path under that prefix, and the
entry's leaf is the head value (`true` when none is written) or, for `contains`, one element
of the set at that path. The rule set's value is the object those entries build (`{}` when
no entry is given), merged with the documents of the tree nodes under it.

Merging follows OPA: entries that agree merge quietly, `contains` sets union (including with
an overlapping set rule), and a complete rule's whole object value is atomic — another rule
defining inside it beyond what it already holds is `eval_conflict_error`
(`object keys must be unique`), as are two different values at one path and a value where
another entry puts an object or a set.

The evaluator registers rule kind `ref` and computes the value the first time the context
cache is asked for it, the partial-object leaf's pattern.
