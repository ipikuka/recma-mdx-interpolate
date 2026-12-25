import type {
  Literal,
  TemplateElement,
  TemplateLiteral,
  Expression,
  ArrayExpression,
  ArrowFunctionExpression,
} from "estree";
import { parseExpressionAt } from "acorn";
import { visit } from "estree-util-visit";

// matches {{expression}} or {expression}
const regex_braced = /\{\{([^{}]+)\}\}|\{([^{}]+)\}/g;

// the same for the URLs, in which the curly braces are encoded as %7B and %7D (they may be literal as well in raw html)
const regex_braced_url =
  /(?:%7B|\{){2}((?:(?!%7B|%7D)[^{}])+)(?:%7D|\}){2}|(?:%7B|\{)((?:(?!%7B|%7D)[^{}])+)(?:%7D|\})/gi;

// a utility for type predicate (estree node type guards)
function isNodeType<T extends { type: string }>(node: unknown, type: T["type"]): node is T {
  return typeof node === "object" && node !== null && "type" in node && node.type === type;
}

export const isArrayExpression = (node: unknown): node is ArrayExpression =>
  isNodeType<ArrayExpression>(node, "ArrayExpression");

export const isStringLiteral = (node: unknown): node is Literal & { value: string } =>
  isNodeType<Literal & { value: string }>(node, "Literal") && typeof node.value === "string";

// matches the prefix in {prefix:expression}, but not the colon in a ternary, a string, a call or a bracket
const regex_prefix = /^[^:?'"`([]*:/;

// matches {my-name} and {my-name.version}, which are most likely not a subtraction; but not {count-1}
const regex_dashed_name =
  /^[\p{ID_Start}$_][\p{ID_Continue}$]*(?:-[\p{ID_Start}$_][\p{ID_Continue}$]*)+(?:\.[\p{ID_Continue}$-]+)*$/u;

// matches a string or a regular expression (to skip), or a dashed key like ".my-name"
const regex_dashed_key =
  /(["'`])(?:\\.|(?!\1)[^\\])*\1|(?<=[(,=:]\s*)\/(?:\\.|[^/\\])+\/|(?<=[\p{ID_Continue}$)\]])(?<!(?<![\p{ID_Continue}$])\d+)(\?)?\.([\p{ID_Continue}$]+-[\p{ID_Continue}$-]*)/gu;

/**
 * Parses the source in the curly braces as a JavaScript expression.
 * Returns undefined if it is not an expression, so the caller can keep the text as it is.
 */
function parseExpression(input: string): Expression | undefined {
  const source = input.replace(regex_prefix, "").trim();

  if (regex_dashed_name.test(source)) return;

  // props.my-name --> props["my-name"]
  const code = source.replace(
    regex_dashed_key,
    (match: string, _quote: string, optional: string | undefined, key: string | undefined) =>
      key ? `${optional ? "?." : ""}["${key}"]` : match,
  );

  let expression: Expression;

  try {
    // "code" has no curly brace, so it can not get out of the template literal; that ensures it is parsed entirely.
    // The function is not async, so "await" is not accepted; the line break is for a trailing line comment.
    const arrow = parseExpressionAt(`() => \`\${${code}\n}\``, 0, {
      ecmaVersion: "latest",
      sourceType: "module",
    }) as unknown as ArrowFunctionExpression;

    expression = (arrow.body as TemplateLiteral).expressions[0];
  } catch {
    return;
  }

  // {a, b} is most likely a text
  if (expression.type === "SequenceExpression") return;

  // the positions belong to the piece of code above, not to the document
  visit(expression, (node) => {
    Reflect.deleteProperty(node, "start");
    Reflect.deleteProperty(node, "end");
  });

  return expression;
}

export type SkipExpression = (expression: Expression) => boolean;

/**
 * The static texts of a value, and the expressions between them;
 * there is always one more text than the expressions, a text may be empty.
 */
type Parts = { texts: string[]; expressions: Expression[] };

/**
 * Splits a value into parts; "parse" returns undefined for a match to keep it in the static text.
 * Returns undefined if there is nothing to interpolate.
 */
function split(
  value: string,
  regex: RegExp,
  parse: (match: RegExpExecArray) => Expression | undefined,
  skipExpression: SkipExpression | undefined,
): Parts | undefined {
  const texts: string[] = [];
  const expressions: Expression[] = [];

  let lastIndex = 0;

  // "matchAll" works on a copy of the regex, so it is safe to share a global one
  for (const match of value.matchAll(regex)) {
    const expression = parse(match);

    // not an expression or not wanted, keep it in the static text
    if (!expression || skipExpression?.(expression)) continue;

    // Always push the in-between or leading text (even if empty)
    texts.push(value.slice(lastIndex, match.index));

    // Push the expression, for example MemberExpression or Identifier
    expressions.push(expression);

    lastIndex = match.index + match[0].length;
  }

  if (!expressions.length) return;

  // Always push final text (even if "")
  texts.push(value.slice(lastIndex));

  return { texts, expressions };
}

/**
 * Returns the expression itself if there is nothing else, otherwise a TemplateLiteral
 */
function composeExpressionOrTemplateLiteral({ texts, expressions }: Parts): Expression {
  // If the entire value is just a single expression like "{props.x}"
  if (expressions.length === 1 && texts.every((text) => text === "")) return expressions[0];

  return {
    type: "TemplateLiteral",
    quasis: texts.map((text, i) => makeTemplateElement(text, i === texts.length - 1)),
    expressions,
  };
}

/**
 * Interpolates the content of a code, for example "pnpm add {{name}}@{{props.version}}".
 * Returns undefined if there is nothing to interpolate; otherwise,
 * an ArrayExpression of the texts and the expressions, or a single expression for JSX.
 */
export function composeCodeFence(
  value: string,
  regex: RegExp,
  jsx: boolean,
  skipExpression: SkipExpression | undefined,
): Expression | undefined {
  const parts = split(value, regex, (match) => parseExpression(match[1]), skipExpression);

  if (!parts) return;

  if (jsx) return composeExpressionOrTemplateLiteral(parts);

  return {
    type: "ArrayExpression",
    elements: parts.texts.flatMap((text, i) => [
      // 1. Push preceding static text as a Literal (if not empty); the last one is the remaining static text
      ...(text ? [{ type: "Literal" as const, value: text }] : []),
      // 2. Push the dynamic expression (MemberExpression or Identifier), there is none after the last text
      ...parts.expressions.slice(i, i + 1),
    ]),
  };
}

/**
 * Parses a string with {brackets} and returns,
 * the expression itself if the entire value is just a single expression;
 * TemplateLiteral if it contains static text mixed with expressions;
 * undefined if there is nothing to interpolate.
 *
 * In a URL, only the braced parts are decoded; the rest is kept as it is.
 */
export function composeInterpolation(
  value: string,
  isURL: boolean,
  skipExpression: SkipExpression | undefined,
): Expression | undefined {
  const parts = split(
    value,
    isURL ? regex_braced_url : regex_braced,
    (match) => {
      const source = match[1] ?? match[2];
      const decoded = match[0].startsWith("%") ? safeDecodeURI(source) : source;

      return decoded === undefined ? undefined : parseExpression(decoded);
    },
    skipExpression,
  );

  return parts && composeExpressionOrTemplateLiteral(parts);
}

function safeDecodeURI(value: string): string | undefined {
  try {
    return decodeURI(value);
  } catch {
    return;
  }
}

function makeTemplateElement(text: string, tail: boolean): TemplateElement {
  return {
    type: "TemplateElement",
    // escape what has a meaning in a template literal: backslash, backtick and "${"
    value: { raw: text.replace(/\\|`|\$(?=\{)/g, "\\$&"), cooked: text },
    tail,
  };
}

export function filterNameAllowOrExclude(
  name: string,
  allowed: string | string[] | true,
  excluded: string | string[] | true | undefined,
): boolean {
  // Handle exclusions
  if (excluded) {
    if (excluded === true) return false;
    if (typeof excluded === "string") {
      if (excluded === name) return false;
    } else {
      if (excluded.includes(name)) return false;
    }
  }

  // Handle inclusions
  if (allowed === true) return true;
  return typeof allowed === "string" ? allowed === name : allowed.includes(name);
}

/**
 * Reverses the string and replaces structural characters (brackets, etc.)
 * with their mirrored counterparts.
 */
const mirrorString = (text: string): string => {
  const mapping: Record<string, string> = {
    "(": ")",
    ")": "(",
    "[": "]",
    "]": "[",
    "{": "}",
    "}": "{",
    "<": ">",
    ">": "<",
  };

  return Array.from(text)
    .reverse()
    .map((char) => mapping[char] || char)
    .join("");
};

/**
 * Professional Escape Function
 * Escapes EVERY character that isn't a letter or a number or underscore.
 * This is the safest way to handle symbols like $, <, :, [, etc.
 */
const escapeRegex = (s: string) => s.replace(/[^a-zA-Z0-9_]/g, "\\$&");

/**
 * Generates a dynamic regex for interpolation syntax in code fences.
 * It strictly captures valid JavaScript identifiers or member expressions (e.g., name or props.user.name).
 * The target is capturing JavaScript object keys or dot-notated member expressions.
 */
export function getInterpolationRegexForCodeFence(open: string, strict: boolean): RegExp {
  const close = mirrorString(open);

  const escapedOpen = escapeRegex(open);
  const escapedClose = escapeRegex(close);

  /**
   * Regex Logic:
   * 1. ${escapedOpen} : Start delimiter (e.g., \$\$)
   * 2. (strict === false) \s* : Optional whitespace before the expression
   * 3. ([a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$-]*)*) :
   *    - [a-zA-Z_$] : First identifier must start with a letter, _ or $
   *    - [\w$]* : Remaining characters of the first identifier may include alphanumeric, _ or $
   *    - (?:\.[a-zA-Z_$][\w$-]*)* : Optional member expressions using dot notation
   *      where each property:
   *        • starts with a letter, _ or $
   *        • may contain alphanumeric, _, $, or dash (-)
   *      This allows patterns like: name, version.name, version.my-name
   * 4. (strict === false) \s* : Optional whitespace after the expression
   * 5. ${escapedClose} : End delimiter
   */
  return strict
    ? new RegExp(
        `${escapedOpen}([a-zA-Z_$][\\w$]*(?:\\.[a-zA-Z_$][\\w$-]*)*)${escapedClose}`,
        "g",
      )
    : new RegExp(
        `${escapedOpen}\\s*([a-zA-Z_$][\\w$]*(?:\\.[a-zA-Z_$][\\w$-]*)*)\\s*${escapedClose}`,
        "g",
      );
}
