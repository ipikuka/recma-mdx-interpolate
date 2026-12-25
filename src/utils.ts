import type {
  Literal,
  Identifier,
  MemberExpression,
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

const regexc_codefence = /\{!%&([^{}]+)&%!}/g; // with capture group, matches {!%&expression&%!}

const regex_codefence_if_entire = /^\{!%&[^{}]+&%!}$/; // matches if the entire string is exactly one expression like {!%&expression&%!}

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

/**
 * Composes a MemberExpression or Identifier from a dot-notated string.
 */
function composeMemberExpressionOrIdentifier(value: string): MemberExpression | Identifier {
  const parts = value.split(".");

  // Base case: single identifier (e.g., "a")
  if (parts.length === 1) {
    return {
      type: "Identifier",
      name: parts[0],
    };
  }

  // Recursive case: "a.b.c" → Member(Member(a, b), c)

  const lastPart = parts[parts.length - 1];
  const remainingPath = parts.slice(0, -1).join(".");

  const isComputed = lastPart.includes("-");

  return {
    type: "MemberExpression",
    object: composeMemberExpressionOrIdentifier(remainingPath),
    property: isComputed
      ? { type: "Literal", value: lastPart }
      : { type: "Identifier", name: lastPart },
    computed: isComputed,
    optional: false,
  };
}

/**
 * Parses a string with {!%&brackets&%!} and returns an ArrayExpression AST node.
 */
export function composeArrayExpressionForCodeFence(value: string): ArrayExpression {
  const elements: Expression[] = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  // If the entire value is just a single expression like "{!%&props.x&%!}"
  if (regex_codefence_if_entire.test(value)) {
    return {
      type: "ArrayExpression",
      elements: [composeMemberExpressionOrIdentifier(value.slice(4, -4))],
    };
  }

  while ((match = regexc_codefence.exec(value)) !== null) {
    const [whole, expr] = match;
    const index = match.index;

    // 1. Push preceding static text as a Literal (if not empty)
    const precedingText = value.slice(lastIndex, index);
    if (precedingText) {
      elements.push({ type: "Literal", value: precedingText });
    }

    // 2. Push the dynamic expression (MemberExpression or Identifier)
    elements.push(composeMemberExpressionOrIdentifier(expr.trim()));

    lastIndex = index + whole.length;
  }

  // 3. Push any remaining static text as a Literal
  const remainingText = value.slice(lastIndex);
  if (remainingText) {
    elements.push({ type: "Literal", value: remainingText });
  }

  return {
    type: "ArrayExpression",
    elements,
  };
}

/**
 * Parses a string with {!%&brackets&%!} and returns if,
 * MemberExpression or Identifier if the entire value is just a single expression
 * TemplateLiteral if it contains static text mixed with expressions.
 */
export function composeTemplateLiteralForCodeFence(
  value: string,
): TemplateLiteral | MemberExpression | Identifier {
  const quasis: TemplateElement[] = [];
  const expressions: Expression[] = [];

  const regex = regexc_codefence; // Matches {!%&expression&%!}
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  // If the entire value is just a single expression like "{props.x}"
  if (regex_codefence_if_entire.test(value)) {
    return composeMemberExpressionOrIdentifier(value.slice(4, -4));
  }

  while ((match = regex.exec(value)) !== null) {
    const [whole, expr] = match;
    const index = match.index;

    // Always push the in-between or leading text (even if empty)
    const raw = value.slice(lastIndex, index);
    quasis.push(makeTemplateElement(raw));

    // Push the expression as MemberExpression or Identifier
    expressions.push(composeMemberExpressionOrIdentifier(expr.trim()));

    lastIndex = index + whole.length;
  }

  // Always push final quasi (even if "")
  const tailRaw = value.slice(lastIndex);
  quasis.push(makeTemplateElement(tailRaw));

  // Validate shape
  if (quasis.length !== expressions.length + 1) {
    throw new Error(
      `TemplateLiteral malformed: quasis.length=${quasis.length}, expressions.length=${expressions.length}`,
    );
  }

  // Fix tail flag
  for (let i = 0; i < quasis.length; i++) {
    quasis[i].tail = i === quasis.length - 1;
  }

  return {
    type: "TemplateLiteral",
    quasis,
    expressions,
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
export function composeInterpolation(value: string, isURL: boolean): Expression | undefined {
  const quasis: TemplateElement[] = [];
  const expressions: Expression[] = [];

  let lastIndex = 0;

  for (const match of value.matchAll(isURL ? regex_braced_url : regex_braced)) {
    const whole = match[0];
    const source = match[1] ?? match[2];

    const decoded = whole.startsWith("%") ? safeDecodeURI(source) : source;
    const expression = decoded === undefined ? undefined : parseExpression(decoded);

    // not an expression, keep it in the static text
    if (!expression) continue;

    // the entire value is just a single expression like "{props.x}"
    if (whole === value) return expression;

    // Always push the in-between or leading text (even if empty)
    quasis.push(makeTemplateElement(value.slice(lastIndex, match.index)));
    expressions.push(expression);

    lastIndex = match.index + whole.length;
  }

  if (!expressions.length) return;

  // Always push final quasi (even if "")
  quasis.push({ ...makeTemplateElement(value.slice(lastIndex)), tail: true });

  return { type: "TemplateLiteral", quasis, expressions };
}

function safeDecodeURI(value: string): string | undefined {
  try {
    return decodeURI(value);
  } catch {
    return;
  }
}

function makeTemplateElement(text: string): TemplateElement {
  return {
    type: "TemplateElement",
    // escape what has a meaning in a template literal: backslash, backtick and "${"
    value: { raw: text.replace(/\\|`|\$(?=\{)/g, "\\$&"), cooked: text },
    tail: false,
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
