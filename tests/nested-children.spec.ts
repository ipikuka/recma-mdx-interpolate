import type { Element, Root } from "hast";
import dedent from "dedent";

import { run } from "./util/run.js";

const props = { x: "X", alt: "ALT", title: "T", fn: (value: string) => value };

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

/**
 * puts each line of a code block into a <span>, as rehype-prism-plus does
 */
const rehypeCodeLines = () => (tree: Root) => {
  const [pre] = tree.children as Element[];
  const [code] = pre.children as Element[];
  const [text] = code.children;

  if (text.type !== "text") return;

  code.children = text.value
    .trimEnd()
    .split("\n")
    .map((line) => ({
      type: "element",
      tagName: "span",
      properties: { className: ["code-line"] },
      children: [{ type: "text", value: `${line}\n` }],
    }));
};

describe.each(output)("recma-mdx-interpolate, nested children, output is %s", (_, jsx) => {
  const find = async (
    source: string,
    type: string,
    options: Partial<Parameters<typeof run>[1]> = {},
  ) =>
    (await run(source, { jsx, props, ...options })).filter((element) => element.type === type);

  // ******************************************
  it.each(["md", "mdx"] as const)(
    "interpolates a code block with a highlighter, with one line or more, format %s",
    async (format) => {
      const options = { format, rehypePlugins: [rehypeCodeLines] };

      const one = dedent`
        \`\`\`bash
        npm i {{props.x}}
        \`\`\`
      `;
      const [codeOne] = await find(one, "code", options);
      expect(codeOne.text).toBe("npm i X\n");

      const two = dedent`
        \`\`\`bash
        npm i {{props.x}}
        npm i {{props.x}}
        \`\`\`
      `;
      const [codeTwo] = await find(two, "code", options);
      expect(codeTwo.text).toBe("npm i X\nnpm i X\n");

      const [excluded] = await find(one, "code", { ...options, exclude: { code: true } });
      expect(excluded.text).toBe("npm i {{props.x}}\n");
    },
  );

  // ******************************************
  it("interpolates the text of a link in other elements, format md", async () => {
    const text = async (source: string) => (await find(source, "a", { format: "md" }))[0].text;

    expect(await text("[**{props.x}**](url)")).toBe("X");
    expect(await text("[***a {props.x}***](url)")).toBe("a X");
    expect(await text("[a **{props.x}**](url)")).toBe("a X");
  });

  // ******************************************
  it.each(["md", "mdx"] as const)(
    "a code in a link has its own syntax, format %s",
    async (format) => {
      const text = async (source: string) => (await find(source, "a", { format }))[0].text;

      expect(await text("[`{props.x}`](url)")).toBe("{props.x}");
      expect(await text("[a `{props.x}`](url)")).toBe("a {props.x}");
      expect(await text("[`{{props.x}}`](url)")).toBe("X");
      expect(await text("[a `{{props.x}}`](url)")).toBe("a X");
    },
  );

  // ******************************************
  it("an excluded image stays as it is in a link too", async () => {
    const exclude = { img: true } as const;

    for (const source of ["[![{props.alt}](i.png)](url)", "[a ![{props.alt}](i.png)](url)"]) {
      const [included] = await find(source, "img", { format: "md" });
      expect(included.props.alt).toBe("ALT");

      const [excluded] = await find(source, "img", { format: "md", exclude });
      expect(excluded.props.alt).toBe("{props.alt}");
    }
  });

  // ******************************************
  it("does not touch the strings in the expressions of the user", async () => {
    const [one] = await find('[{props.fn("{props.x}")}](url)', "a");
    expect(one.text).toBe("{props.x}");

    const [two] = await find('[a {props.fn("{props.x}")}](url)', "a");
    expect(two.text).toBe("a {props.x}");
  });
});
