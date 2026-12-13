# L081-semver

`semver.is_valid` and `semver.compare`, in `src/builtins/semver.js`.

OPA v1.23.0 parses with Masterminds/semver's `StrictNewVersion`: a full SemVer 2.0.0 version only.
MAJOR.MINOR.PATCH, no leading zeroes, each segment within uint64; optional pre-release of dot-separated
`[0-9A-Za-z-]` identifiers (non-empty, numeric ones without leading zeroes); optional build metadata of
dot-separated `[0-9A-Za-z-]` identifiers (non-empty, leading zeroes allowed). A leading `v`, a missing
segment, and empty pre-release/build sections (`1.2.3-`, `1.2.3+`) are invalid.

`semver.is_valid` takes `any`: a non-string is `false`, never an error. `semver.compare` refuses an invalid
operand with eval_builtin_error `semver.compare: operand <pos>: string "<text>" is not a valid SemVer`
(operand 1 first); whether that stops the query is the evaluator's strictness call. Precedence is SemVer
section 11, build metadata ignored, answering -1, 0 or 1. Numeric pre-release identifiers compare by digit
length then lexically, so identifiers past uint64 still order correctly.

Exports `parseSemver(text)` (parsed version or null) and `compareSemver(a, b)` for later leaves.
