# L022-some

`some x, y`: declared locals and their scope.

The literal's parse function reads the declared variables and hands `some x in xs` / `some k, v in xs` to the
`some in` syntax entry (L024-some-in) with the variables read so far; until that leaf lands, its entry throws
not-implemented and the parser core's fallback reads the literal whole, so `some … in` answers as it did at the
head. The `Some` node holds and binds nothing itself.

Scope is the landed machinery's: the `locals` stage (L012-assign) declares the variables in their body (a rule's
head sees them), and refuses a second declaration (`var x declared above`), an assignment of a declared variable,
a declaration after an assignment (`var x assigned above`) and a declared variable nothing uses
(`declared var x unused`); the modules stage keeps a declared name from resolving to a rule or an import, so the
local shadows both. A reference before the declaration in the same body keeps the outer name it had.

Two answers the core's stopgaps got wrong are this leaf's:

- A root document declared in the query (`some input; input = 1`) is the local it declares, as a query's
  `input := 1` already is: bare mentions after the declaration are rewritten to the variable (a `with` target
  still names the document), and an indexed mention reads the bound local. Declared in a module's rule it is
  OPA's compile error `variables must not shadow input (use a different variable name)` (likewise `data`),
  raised after the stages and over a later stage's refusal (recursion, safety, types, the unused-variable
  error), as OPA's rewrite of the locals runs before those checks.
- A relation whose one side is a ref that iterates a declared variable the other side reads
  (`foo == input.foos[foo]`, likewise `<`, `!=`, …) binds that variable by the ref's iteration whichever side
  the ref stands on, as OPA's safety rewrite evaluates the ref first. When the relation as written yields
  nothing, it is read the other way round; a relation that already yields is left alone.

Known limits: a declared root document indexed before it is bound (`some input; input.x = 1`) is refused as
unsafe by the core's safety stopgap, as OPA refuses it; negation and `every` bodies are their own leaves'
(L021, L025), so `some` inside them answers as those stopgaps do.
