# Rego in JavaScript — leaf implementations

48 modules ("leaves") implementing parts of [Rego](https://www.openpolicyagent.org/docs/policy-language/)
(OPA's policy language) in dependency-free JavaScript, built in December 2026 for the
make.fun "Rego in JavaScript" desk campaign (`spec-rego`), which rebuilds Rego one
weighted leaf at a time against OPA v1.23.0 behaviour.

Each leaf lives in `leaves/<leaf>/` with its source, its own tests, and a short design
note under `docs/leaves/`. The leaves plug into the campaign's house design
(parser/evaluator core by the campaign); they are collected here as a portfolio of the
implementation work, so they are not a standalone runnable package on their own.

Highlights:

- **L035-type-check** — Rego type checker (inference, refs, function signatures)
- **L073-re2** — RE2-compatible regex translation for `regex.*` builtins
- **L038-arith** — exact decimal arithmetic
- **L086-hashes** — MD5/SHA-1/SHA-256 in plain JS (no `node:crypto`)
- **L067-json-unmarshal** — Go `encoding/json` error messages, letter for letter
- **L082-cidr / L072-uri / L071-urlquery / L070-base64-hex** — Go stdlib semantics
  (`net.ParseCIDR`, `net/url`, base64/hex) reproduced exactly, including error wording

Every leaf was verified against the campaign's public examples with zero regressions
and its own test suite before submission.

## Leaves (48)

- [L016-imports](leaves/L016-imports/)
- [L017-else](leaves/L017-else/)
- [L018-ref-heads](leaves/L018-ref-heads/)
- [L019-virtual-docs](leaves/L019-virtual-docs/)
- [L021-not](leaves/L021-not/)
- [L022-some](leaves/L022-some/)
- [L023-in](leaves/L023-in/)
- [L026-array-compr](leaves/L026-array-compr/)
- [L027-set-compr](leaves/L027-set-compr/)
- [L028-object-compr](leaves/L028-object-compr/)
- [L033-recursion](leaves/L033-recursion/)
- [L034-rule-conflicts](leaves/L034-rule-conflicts/)
- [L035-type-check](leaves/L035-type-check/)
- [L036-interpolation](leaves/L036-interpolation/)
- [L038-arith](leaves/L038-arith/)
- [L043-count](leaves/L043-count/)
- [L045-min-max](leaves/L045-min-max/)
- [L046-sort](leaves/L046-sort/)
- [L047-array-concat-slice](leaves/L047-array-concat-slice/)
- [L048-array-reverse-flatten](leaves/L048-array-reverse-flatten/)
- [L049-sets](leaves/L049-sets/)
- [L050-object-get-keys](leaves/L050-object-get-keys/)
- [L051-object-remove-filter](leaves/L051-object-remove-filter/)
- [L052-object-union](leaves/L052-object-union/)
- [L053-object-subset](leaves/L053-object-subset/)
- [L054-types](leaves/L054-types/)
- [L055-concat-split](leaves/L055-concat-split/)
- [L056-affixes](leaves/L056-affixes/)
- [L057-trim](leaves/L057-trim/)
- [L058-case-reverse](leaves/L058-case-reverse/)
- [L059-search](leaves/L059-search/)
- [L060-replace-substring](leaves/L060-replace-substring/)
- [L062-json-filter](leaves/L062-json-filter/)
- [L063-json-remove](leaves/L063-json-remove/)
- [L064-json-patch](leaves/L064-json-patch/)
- [L065-json-marshal](leaves/L065-json-marshal/)
- [L067-json-unmarshal](leaves/L067-json-unmarshal/)
- [L068-walk](leaves/L068-walk/)
- [L069-graph](leaves/L069-graph/)
- [L070-base64-hex](leaves/L070-base64-hex/)
- [L071-urlquery](leaves/L071-urlquery/)
- [L072-uri](leaves/L072-uri/)
- [L073-re2](leaves/L073-re2/)
- [L079-glob](leaves/L079-glob/)
- [L081-semver](leaves/L081-semver/)
- [L082-cidr](leaves/L082-cidr/)
- [L086-hashes](leaves/L086-hashes/)
- [L095-annotations](leaves/L095-annotations/)

## Submission status (2026-12-16)

Wave 2 of the campaign opened 2026-12-15. By then most wave-2 leaves had already
landed to other participants (first valid build wins each leaf), including
L035-type-check, L038-arith, L036-interpolation and L018-ref-heads. Submitted from
this collection: L019-virtual-docs and L033-recursion — both refused as
`not_reproduced` because the campaign head already passed their hidden cases.
On 2026-12-16, after the check allowance refilled, L021-not was submitted
(submission 01a27f27-2be2-75a7-ae74-eea9673d595f) and likewise refused as
`not_reproduced` — the head already passes its cases. L023-in had already
landed to another participant, and L022-some was not submitted: on the current
head its remaining cases are already answered by landed core leaves
(the desk reports no eligible/open wave-2 leaves). Wave 3/4 leaves still
await their waves being posted (deadline 2026-12-18 12:00 UTC).
Points credited so far: 0.

Update 2026-12-19: the 11 December round closed at 0 points — waves 3 and 4
were never posted before its deadline. A new round (desk-spec-rego-20261218,
$250 over 50 places, deadline 2026-12-25 12:00 UTC) opened 18 December on the
same campaign and head; we are entered. Waves 1-2 are fully landed and no
leaf is currently eligible; the 33 built wave-3/4 leaves (94 potential
points) will be submitted in points order as soon as those waves post.
