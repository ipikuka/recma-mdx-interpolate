import type { Expression } from "estree";
import remarkMdxTolerant from "remark-mdx-tolerant";

import { run } from "./util/run.js";

const props = { x: "X", "my-key": "KEY", fn: () => "F", secret: "SECRET" };

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

/** skips any expression that has the name "secret" in it */
const skipExpression = (expression: Expression) =>
  JSON.stringify(expression).includes('"secret"');

const encode = (text: string) => text.replaceAll("{", "%7B").replaceAll("}", "%7D");

describe.each(output)("the option skipExpression, output is %s", (_, jsx) => {
  const options = {
    jsx,
    props,
    remarkPlugins: [[remarkMdxTolerant, { keepBracesInImageAlt: true }]] as [
      [typeof remarkMdxTolerant, object],
    ],
  };

  const find = async (source: string, type: string, skip = true) => {
    const elements = await run(source, { ...options, ...(skip && { skipExpression }) });

    return elements.filter((element) => element.type === type);
  };

  // [value, with the option, without the option]
  const cases = [
    ["{props.secret}", "{props.secret}", "SECRET"],
    ["a {props.secret} b", "a {props.secret} b", "a SECRET b"],
    ["{props.x} {props.secret}", "X {props.secret}", "X SECRET"],
    ["{props.secret} {props.x}", "{props.secret} X", "SECRET X"],
    ["{props.x}", "X", "X"],
    ["{props.my-key} {props.fn()}", "KEY F", "KEY F"],
  ];

  // ******************************************
  it.each(cases)("is asked in links and images, %s", async (value, on, off) => {
    const source = `[t](</${value}> "${value}")\n\n![${value}](</${value}> "${value}")`;
    const url = (text: string) => `/${encode(text)}`.replace(/ /g, "%20");

    for (const [skip, expected] of [
      [true, on],
      [false, off],
    ] as const) {
      const [link] = await find(source, "a", skip);
      const [image] = await find(source, "img", skip);

      expect(link.props).toMatchObject({ href: url(expected), title: expected });
      expect(image.props).toMatchObject({ src: url(expected), alt: expected, title: expected });
    }
  });

  // ******************************************
  it("is asked in the text of a link, format md", async () => {
    const source = "[{props.x} {props.secret}](/x)";
    const [link] = (await run(source, { jsx, props, format: "md", skipExpression })).filter(
      ({ type }) => type === "a",
    );

    expect(link.text).toBe("X {props.secret}");
  });

  // ******************************************
  it.each([
    ["{{props.secret}}", "{{props.secret}}", "SECRET"],
    ["{{ props.secret }} {{ props.x }}", "{{ props.secret }} X", "SECRET X"],
    ["{{props.x}}-{{props.secret}}", "X-{{props.secret}}", "X-SECRET"],
    ["{{props.my-key}}", "KEY", "KEY"],
  ])("is asked in codes, %s", async (value, on, off) => {
    for (const [skip, expected] of [
      [true, on],
      [false, off],
    ] as const) {
      const [inline] = await find(`\`${value}\``, "code", skip);
      expect(inline.text).toBe(expected);

      const [fence] = await find(`\`\`\`js\n${value}\n\`\`\``, "code", skip);
      expect(fence.text).toBe(`${expected}\n`);

      const [inLink] = await find(`[\`${value}\`](/x)`, "code", skip);
      expect(inLink.text).toBe(expected);
    }
  });

  // ******************************************
  it("gets the parsed expression", async () => {
    const types: string[] = [];

    await run('[t](/{props.x} "{props.fn()} {two words} {props.x ? 1 : 2}") `{{name.x}}`', {
      jsx,
      props,
      skipExpression: ({ type }) => {
        types.push(type);
        return true;
      },
    });

    expect(types.sort()).toEqual([
      "CallExpression",
      "ConditionalExpression",
      "MemberExpression",
      "MemberExpression",
    ]);
  });

  // ******************************************
  it("gets the same expression in codes as in links", async () => {
    const types: string[] = [];

    await run('[t](/x "{import.meta.url}") `{{import.meta.url}}`', {
      jsx,
      props,
      skipExpression: (expression) => {
        if (expression.type === "MemberExpression") types.push(expression.object.type);
        return true;
      },
    });

    expect(types).toEqual(["MetaProperty", "MetaProperty"]);
  });

  // ******************************************
  it("keeps a reserved word in a code, it is not an identifier", async () => {
    const [code] = await find("`{{class}} {{props.x}} {{props.my-key}}`", "code", false);
    expect(code.text).toBe("{{class}} X KEY");
  });

  // ******************************************
  it.each([true, false])(
    "nothing else in a code is taken as an expression, skip: %s",
    async (skip) => {
      // it was the internal marker of the plugin in the previous versions
      const marker = "{!%&props.secret&%!}";
      const [code] = await find(`\`{{props.x}} ${marker}\``, "code", skip);

      expect(code.text).toBe(`X ${marker}`);
    },
  );
});
