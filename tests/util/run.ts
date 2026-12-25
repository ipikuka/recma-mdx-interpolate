/// <reference types="jest" />
import ts from "typescript";

import { compile } from "./index.js";

type Props = Record<string, unknown>;
type Element = { type: unknown; props: Props };

const isElement = (node: unknown): node is Element =>
  typeof node === "object" && node !== null && "type" in node && "props" in node;

const isArray = (node: unknown): node is unknown[] => Array.isArray(node);

const createElement = (type: unknown, props: Props | null, ...children: unknown[]) => ({
  type,
  props: children.length ? { ...props, children } : { ...props },
});

const jsxRuntime = { Fragment: "fragment", jsx: createElement, jsxs: createElement };

/**
 * Compiles the source, runs the output, and returns the elements in the document order.
 * The children of an element are joined into a "text".
 */
export const run = async (
  source: string,
  options: Parameters<typeof compile>[1] & { props?: Props },
): Promise<{ type: string; props: Props; text: string }[]> => {
  const { props = {}, ...rest } = options;

  const { outputText } = ts.transpileModule(await compile(source, rest), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      jsxFactory: "createElement",
      jsxFragmentFactory: "Fragment",
    },
  });

  const exports: { default?: (props: Props) => unknown } = {};

  new Function("exports", "require", "createElement", "Fragment", outputText)(
    exports,
    () => jsxRuntime,
    createElement,
    "fragment",
  );

  const elements: { type: string; props: Props; text: string }[] = [];

  const walk = (node: unknown): string => {
    if (isArray(node)) return node.map(walk).join("");
    if (!isElement(node)) return typeof node === "boolean" ? "" : String(node ?? "");
    if (typeof node.type === "function") return walk(node.type(node.props));

    const element = { type: String(node.type), props: node.props, text: "" };
    elements.push(element);
    element.text = walk(node.props.children);
    return element.text;
  };

  walk(exports.default?.(props));

  return elements;
};
