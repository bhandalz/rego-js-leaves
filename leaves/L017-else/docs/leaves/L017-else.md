# L017-else

`else` chains on complete rules and functions.

A chain is tried branch by branch, in source order. The first branch whose body holds and
whose head value is defined gives the definition's values — every value that branch gives,
so two different ones are the caller's conflict error, as OPA's `xs[_]` in an else head is.
A branch whose body does not hold, or whose head is undefined under every answer of its
body, falls through to the next branch; no branch answering is undefined, and a `default`
behind the chain answers only then. A head value of `false` is a value like any other and
does not fall through. A builtin's error inside a branch is set aside (fatal only under
strict builtin errors) and the branch answers with what it gave before it.

Functions reach the chain through `core/definitions.js`, which asks this leaf's
`values(rule, env, args, accepts)` once the base rule has given no accepted value; a branch
giving only refused values falls through like an undefined one. `entries(rule, env, args)`
gives the same values with the branch that produced each.

The complete leaf follows only the first `else` itself, so after the compile stages each
complete rule with a chain is rewritten into one synthetic `ElseChain` body literal that
walks the whole chain (base branch first) and binds the value it gives; the complete leaf
collects those values as any definition's, conflict error included. The stages have already
resolved names and renamed locals inside every branch as written, so branch bodies run
exactly as parsed.

Known limits, inherited from the head: a conflict value that an else branch gave is listed
at the base rule's line (the parser records no line for an else branch), and rule heads
that are keywords (`else.foo := 1 … else := 2`) do not parse yet — that is the parser's.
