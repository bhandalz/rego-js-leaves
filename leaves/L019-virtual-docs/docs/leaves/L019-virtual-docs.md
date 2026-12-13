# L019-virtual-docs

Virtual documents: a ref that stops above rules (a package as an object), variables in refs over the
rule tree, dynamic dispatch.

`src/eval/virtual-docs.js` registers the `extent` hook: the extent of a rule-tree node is an object
of every child's document — a child rule's value, a child package's extent, recursively. A child
that is undefined, and a function, contribute nothing, so an empty package is `{}` and a package
holding only a function is `{}` too.

The evaluation core already walks ground refs segment by segment and iterates a variable over a
flat package by its extent. This leaf adds the remaining dispatch: a data ref whose first unbound
variable segment stands over a node whose children are themselves packages, or over a node the base
document also stands under, binds the variable to every key of the node's document — the extent
merged over the base document at that path — and the rest of the ref walks on in each value.
`data.a[k]`, `data[k]` and `data.a[k].p` therefore reach every child package, and a variable over a
node with base data under it binds to base and virtual keys alike. Every other ref is left to the
core exactly as before.
