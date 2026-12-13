# L033-recursion

The `recursion` compile stage: rules and functions that depend on themselves.

The stage builds the rule graph over the rule tree the `modules` stage made: an edge from a rule
set to every rule set a `data` ref in its rules may read (head segments, key, value, body, else
chain, `with` values, comprehensions and template parts included). A ref whose path is a prefix
of a rule set's path, or extends past it, reads that set; a variable segment matches any one
segment and makes the edge only possible.

The first cycle that starts at a complete rule or a function — rule sets taken in module
file-name order, then source order — is refused with `rego_recursion_error` in OPA's words:
`rule data.test.p is recursive: data.test.p -> data.test.q -> data.test.p`, or `may be
recursive` with the explanation (`data.test[x] refers to data.test.p if x is "p"`) when a
variable segment makes an edge of the cycle only possible. Cycles of every length are caught at
compile time, whether or not the query touches them; the modules stage's stopgap already
refuses the short cycles (a rule on itself, two rules on each other) in the same words before
this stage runs.

A cycle of partial rules alone is not reported from a partial rule: the modules stopgap refuses
its short cycles and evaluation refuses a re-entrant demand in the same words.
