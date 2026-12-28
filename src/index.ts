import type { Plugin } from "unified";
import type {
  Expression,
  ObjectExpression,
  Program,
  Property,
  Node,
  SimpleCallExpression,
} from "estree";
import type { JSXOpeningElement } from "estree-jsx";
import { CONTINUE, SKIP, visit } from "estree-util-visit";

import {
  isStringLiteral,
  isArrayExpression,
  composeCodeFence,
  composeInterpolation,
  getInterpolationRegexForCodeFence,
  filterNameAllowOrExclude,
} from "./utils.js";

type TargetTag = "a" | "img" | "video" | "audio" | "source" | "figcaption" | "code";

const MapOfTargetTagAttributes: Record<TargetTag, string | string[] | true> = {
  a: ["children", "href", "title"],
  img: ["alt", "src", "title"],
  video: ["poster", "src", "title"],
  audio: ["src", "title"],
  source: ["src"],
  figcaption: ["children"],
  code: ["children"],
};

export type InterpolateOptions = {
  /**
   * Disable the plugin (for example when the format is not "mdx")
   */
  disable?: boolean;

  /**
   * Exclude specific tag and attributes
   */
  exclude?: Partial<typeof MapOfTargetTagAttributes>;

  /**
   * The syntax for interpolation in code fences,
   * default is "{{"; the reversed "}}" is implicitly used to close the interpolation.
   * For example, if you set it to "{{", then opening and closing syntax are both "{{" and "}}", then you can write:
   * \`\`\`bash
   * pnpm add @mdx-js/loader@{{props.versions.mdxJsLoader}}
   * \`\`\`
   * You can also set it to other values, such as "[[".
   * \`\`\`bash
   * pnpm add @mdx-js/loader@[[props.versions.mdxJsLoader]]
   * \`\`\`
   * The plugin
   * will look for the opening syntax (e.g., "{{" or "[[" or "<<:") and,
   * will use implicitly the closing syntax (e.g., "}}" or "]]" or ":>>") to identify the interpolation expressions in code fences.
   * This is useful when you want to avoid conflict with language specific syntaxes in code fences.
   * Note: this option only affects code fences, for other tags (a, img, video, audio, source, figcaption), the syntax is always { and }.
   */
  interpolationSyntaxForCodeFence?: string;

  /**
   * Require interpolation expressions to have no leading or trailing spaces (only for code fences)
   * whitespace inside `{{` and `}}` (e.g. `{{name}}` instead of `{{ name }}`).
   */
  strict?: boolean;

  /**
   * Decide which expressions are not interpolated; if it returns `true`, the expression is kept as text.
   * It is called for each expression in all tags, including code fences, before it becomes code.
   *
   * For example, with the function `isDangerousExpression` of `remark-mdx-remove-expressions`,
   * the text `{process.env.KEY}` in the title of a link stays as it is.
   */
  skipExpression?: (expression: Expression) => boolean;
};

const DEFAULT_SETTINGS: InterpolateOptions = {
  disable: false,
  exclude: {},
  interpolationSyntaxForCodeFence: "{{",
  strict: false,
};

const targetTags = Object.keys(MapOfTargetTagAttributes);

const isElementCall = (node: Node | null): node is SimpleCallExpression =>
  node?.type === "CallExpression" &&
  node.callee.type === "Identifier" &&
  ["_jsx", "_jsxs", "_jsxDEV"].includes(node.callee.name);

/**
 * Returns the tag if the first argument of the call is like "_components.a", and the tag is a target
 */
function getTargetTag(node: SimpleCallExpression): TargetTag | undefined {
  const tag = node.arguments.at(0);

  if (
    tag?.type === "MemberExpression" &&
    tag.object.type === "Identifier" &&
    tag.object.name === "_components" &&
    tag.property.type === "Identifier" &&
    targetTags.includes(tag.property.name.toLowerCase())
  ) {
    return tag.property.name as TargetTag;
  }

  return undefined;
}

/**
 * Checks if the node is like "<_components.code>"
 */
const isCodeElement = (node: Node): boolean =>
  node.type === "JSXElement" &&
  node.openingElement.name.type === "JSXMemberExpression" &&
  node.openingElement.name.object.type === "JSXIdentifier" &&
  node.openingElement.name.object.name === "_components" &&
  node.openingElement.name.property.name === "code";

/**
 * Returns the property "children" in the second argument of the call, there is none or one
 */
function getChildren(node: SimpleCallExpression): Property[] {
  const props = node.arguments.at(1);

  /* istanbul ignore next */
  if (props?.type !== "ObjectExpression") return [];

  return props.properties.filter(
    (property): property is Property =>
      property.type === "Property" &&
      property.key.type === "Identifier" &&
      property.key.name === "children",
  );
}

/**
 * It is a recma plugin which transforms the esAST / esTree.
 *
 * It interpolates identifiers wrapped in curly braces in the alt/src/title of the links/images in MDX
 *
 */
const plugin: Plugin<[InterpolateOptions?], Program> = (options) => {
  const settings = Object.assign({}, DEFAULT_SETTINGS, options) as Required<
    Omit<InterpolateOptions, "skipExpression">
  > &
    Pick<InterpolateOptions, "skipExpression">;

  if (settings.disable) return;

  const { skipExpression } = settings;

  const regexForCodeFence = getInterpolationRegexForCodeFence(
    settings.interpolationSyntaxForCodeFence,
    settings.strict,
  );

  const isURL = (name: string) => name === "href" || name === "src" || name === "poster";

  return (tree: Program) => {
    // handle JSX automatic runtime
    visit(tree, (node) => {
      if (node.type !== "CallExpression") return CONTINUE;

      if (
        "name" in node.callee &&
        node.callee.name !== "_jsx" &&
        node.callee.name !== "_jsxDEV" &&
        node.callee.name !== "_jsxs"
      ) {
        return;
      }

      // A CallExpression for an element has two arguments, but the user's own calls may have none
      // We are looking for firstArgument is Literal or MemberExpression
      //                    secondArgument is ObjectExpression

      const secondArgument = node.arguments.at(1);

      let objectExpression: ObjectExpression | undefined;
      let currentTag: TargetTag | undefined;

      /**
       * intentionally commented out, for jsx, jsxs, jsxDev automatic runtime output
       *
       * only mdxjsx elements are Identifier in call expressions (not MemberExpression)
       * so, we can skip them, because mdx-parser already makes interpolation happen in that nodes!
       *
       */
      // if (
      //   firstArgument.type === "Literal" &&
      //   typeof firstArgument.value === "string" &&
      //   targetTags.includes(firstArgument.value.toLowerCase()) &&
      //   secondArgument.type === "ObjectExpression"
      // ) {
      //   objectExpression = secondArgument;
      //   currentTag = firstArgument.value as TargetTag;
      // }

      const targetTag = getTargetTag(node as SimpleCallExpression);

      if (targetTag && secondArgument?.type === "ObjectExpression") {
        objectExpression = secondArgument;
        currentTag = targetTag;
      }

      if (objectExpression && currentTag) {
        const allowedTag = MapOfTargetTagAttributes[currentTag];
        const excludedTag = settings.exclude[currentTag];

        const properties = objectExpression.properties
          .filter((property) => property.type === "Property")
          .filter((property) => {
            /* istanbul ignore next */
            if (property.key.type !== "Identifier") return false;
            const propertyName = property.key.name.toLowerCase();
            return filterNameAllowOrExclude(propertyName, allowedTag, excludedTag);
          });

        properties.forEach((property) => {
          /* istanbul ignore next */
          const name = property.key.type === "Identifier" ? property.key.name : "";

          const processNode = (node: Node | null) => {
            if (!isStringLiteral(node)) return;

            const newNode =
              currentTag === "code"
                ? composeCodeFence(node.value, regexForCodeFence, false, skipExpression)
                : composeInterpolation(node.value, isURL(name), skipExpression);

            if (newNode) Object.assign(node, newNode);
          };

          // the content may be an only child or an array, and may be in other elements, like <strong> in a link
          // or <span> of a highlighter in a code; the expressions of the user are not touched
          const processChildren = (node: Node | null) => {
            if (isArrayExpression(node)) {
              node.elements.forEach(processChildren);
            } else if (isElementCall(node)) {
              // the targets in the content, like <img> or <code> in a link, are processed on their own
              if (getTargetTag(node)) return;

              getChildren(node).forEach((property_) => processChildren(property_.value));
            } else {
              processNode(node);
            }
          };

          if (name === "children") {
            processChildren(property.value);
          } else {
            processNode(property.value);
          }
        });
      }

      return CONTINUE;
    });

    // handle JSX, when { jsx: true }
    visit(tree, (node) => {
      if (node.type !== "JSXElement") return CONTINUE;

      let openingElement: JSXOpeningElement | undefined;
      let currentTag: TargetTag | undefined;

      if (node.openingElement.name.type === "JSXMemberExpression") {
        const jsxMemberExpression = node.openingElement.name;

        if (
          jsxMemberExpression.object.type === "JSXIdentifier" &&
          jsxMemberExpression.object.name === "_components" &&
          jsxMemberExpression.property.type === "JSXIdentifier" &&
          targetTags.includes(jsxMemberExpression.property.name.toLowerCase())
        ) {
          openingElement = node.openingElement;
          currentTag = jsxMemberExpression.property.name as TargetTag;
        }
      }

      /**
       * intentionally commented out, for JSX output
       *
       * only mdxjsx elements have JSXIdentifier tag name (not JSXMemberExpression)
       * so, we can skip them, because mdx-parser already makes interpolation happen in that nodes!
       *
       */
      // if (node.openingElement.name.type === "JSXIdentifier") {
      //   const jsxIdentifier = node.openingElement.name;

      //   if (targetTags.includes(jsxIdentifier.name.toLowerCase())) {
      //     openingElement = node.openingElement;
      //     currentTag = jsxIdentifier.name as TargetTag;
      //   }
      // }

      if (openingElement && currentTag) {
        const allowedTag = MapOfTargetTagAttributes[currentTag];
        const excludedTag = settings.exclude[currentTag];

        const jsxAttributes = openingElement.attributes
          .filter((attr) => attr.type === "JSXAttribute")
          .filter((attr) => {
            /* istanbul ignore next */
            if (attr.name.type !== "JSXIdentifier") return false;
            const attrName = attr.name.name.toLowerCase();
            return filterNameAllowOrExclude(attrName, allowedTag, excludedTag);
          });

        jsxAttributes.forEach((jsxAttribute) => {
          /* istanbul ignore if */
          if (isStringLiteral(jsxAttribute.value)) {
            const expression = composeInterpolation(
              jsxAttribute.value.value,
              isURL(String(jsxAttribute.name.name)),
              skipExpression,
            );

            if (expression) {
              jsxAttribute.value = { type: "JSXExpressionContainer", expression };
            }
          }
        });

        if (filterNameAllowOrExclude("children", allowedTag, excludedTag)) {
          // visit the children of anchors and figure captions
          if (currentTag === "a" || currentTag === "figcaption") {
            visit(node, (node_) => {
              // the code in the content is processed on its own
              if (isCodeElement(node_)) return SKIP;

              if (
                node_.type === "JSXExpressionContainer" &&
                node_.expression.type === "Literal" &&
                typeof node_.expression.value === "string"
              ) {
                const expression = composeInterpolation(
                  node_.expression.value,
                  false,
                  skipExpression,
                );

                if (expression) node_.expression = expression;
              }

              return CONTINUE;
            });
          }

          // visit the children of code
          if (currentTag === "code") {
            visit(node, (node_) => {
              if (
                node_.type === "JSXExpressionContainer" &&
                node_.expression.type === "Literal" &&
                typeof node_.expression.value === "string"
              ) {
                const expression = composeCodeFence(
                  node_.expression.value,
                  regexForCodeFence,
                  true,
                  skipExpression,
                );

                if (expression) node_.expression = expression;
              }
            });
          }
        }
      }

      return CONTINUE;
    });
  };
};

export default plugin;

/*

The plugin basically turns code children from this: 

{
  type: 'Property',
  key: {
    type: 'Identifier',
    name: 'children'
  },
  value: {
    type: 'Literal',
    value: 'pnpm add @mdx-js/loader@{{props.versions.mdxJsLoader}}\n'
  },
  kind: 'init',
  method: false,
  shorthand: false,
  computed: false
}

to this:

{
  type: 'ObjectExpression',
  properties: [
    {
      type: 'Property',
      key: {
        type: 'Identifier',
        name: 'children'
      },
      value: {
        type: 'ArrayExpression',
        elements: [
          {
            type: 'Literal',
            value: 'pnpm add @mdx-js/loader@'
          },
          {
            type: 'MemberExpression',
            object: {
              type: 'MemberExpression',
              object: {
                type: 'Identifier',
                name: 'props'
              },
              property: {
                type: 'Identifier',
                name: 'versions'
              },
              computed: false,
              optional: false
            },
            property: {
              type: 'Identifier',
              name: 'mdxJsLoader'
            },
            computed: false,
            optional: false
          },
          {
            type: 'Literal',
            value: '\n'
          }
        ]
      },
      kind: 'init',
      method: false,
      shorthand: false,
      computed: false
    }
  ]
}

*/
