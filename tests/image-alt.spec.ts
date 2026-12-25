import remarkMdxTolerant from "remark-mdx-tolerant";

import { run } from "./util/run.js";

const props = { a: "A", b: { c: "C", "my-key": "KEY" }, list: ["L0"], fn: () => "F" };

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

describe.each(output)("the alt of an image in MDX, output is %s", (_, jsx) => {
  const alt = async (source: string, keepBracesInImageAlt: boolean) => {
    const elements = await run(source, {
      jsx,
      props,
      remarkPlugins: [[remarkMdxTolerant, { keepBracesInImageAlt }]],
    });

    return elements.find(({ type }) => type === "img")?.props.alt;
  };

  // ******************************************
  it.each([
    ["![{props.a}](/i)", "props.a", "A"],
    ["![{props.b.c}](/i)", "props.b.c", "C"],
    ["![{props.b.my-key}](/i)", "props.b.my-key", "KEY"],
    ["![{props.list[0]}](/i)", "props.list[0]", "L0"],
    ["![{props.fn()}](/i)", "props.fn()", "F"],
    ["![{props.a ? 'yes' : 'no'}](/i)", "props.a ? 'yes' : 'no'", "yes"],
    ["![logo {props.a} of {props.b.c}](/i)", "logo props.a of props.b.c", "logo A of C"],
    ["![**{props.a}** x](/i)", "props.a x", "A x"],
    ["![{props.a}][ref]\n\n[ref]: /i", "props.a", "A"],
    ["[![{props.a}](/i)](/x)", "props.a", "A"],
  ])("needs `keepBracesInImageAlt` of remark-mdx-tolerant, %j", async (source, off, on) => {
    expect(await alt(source, false)).toBe(off);
    expect(await alt(source, true)).toBe(on);
  });

  // ******************************************
  it.each([
    ["export const x = 'X';\n\n![{{x}}](/i)", "X"],
    ["![{{_:props.b.c}}](/i)", "C"],
    ["![{{_:props.a}} of {{_:props.b.c}}](/i)", "A of C"],
    ["![plain](/i)", "plain"],
  ])("does not depend on it, %j", async (source, expected) => {
    expect(await alt(source, false)).toBe(expected);
    expect(await alt(source, true)).toBe(expected);
  });
});
