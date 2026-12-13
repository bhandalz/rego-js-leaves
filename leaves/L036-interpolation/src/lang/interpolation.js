// L036-interpolation: Template strings `$"…{expr}…"` and $`…{expr}…`: values as text, escapes, undefined
// parts. Its row is in DESIGN.md "Leaves". The lexeme reads the whole string into parts, the parse function
// reads each expression as a term, and the evaluator writes the parts left to right, an expression with no
// value as `<undefined>`.

import { defineBuiltin, defineLexeme, defineMatch, defineNode, defineSyntax } from '../core/registry.js';
import { evalTemplate, matchTemplate, templateString } from './interpolation/eval.js';
import { lexTemplate } from './interpolation/lex.js';
import { parseTemplate } from './interpolation/parse.js';

defineLexeme('$', lexTemplate);
defineSyntax('term', 'template', parseTemplate);
defineNode('Template', evalTemplate);
defineMatch('Template', matchTemplate);
defineBuiltin('internal.template_string', { fn: templateString });
