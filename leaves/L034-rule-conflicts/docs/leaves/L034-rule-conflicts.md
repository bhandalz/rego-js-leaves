# L034-rule-conflicts

Rule conflicts at compile time: the `conflicts` stage, exporting `checkRuleConflicts(program)`.

Every rule set is read in the modules stage's order (modules in file-name order, then source order) and
the first set that conflicts with itself is reported as OPA v1.23.0 reports it, one `rego_type_error`:
`conflicting rules <path> found`, an object rule's key variable named after its path (`data.test.p[k]`).
A set conflicts when its kinds are mixed on its path (a complete rule beside a partial set or object, a
function beside a rule), when a default stands beside a kind that takes no default, when several
defaults are defined for it, or when its function definitions — the default among them — differ in
arity. A rule defined twice by `:=` is no compile conflict: it conflicts at evaluation, as in OPA.
Children beside a rule (`p := {"q": 1}` with `p.q := 2`) are not a conflict of this stage.
