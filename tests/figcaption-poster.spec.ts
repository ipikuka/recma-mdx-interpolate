import type { Expression } from "estree";
import type { Link, Paragraph, Root } from "mdast";
import { visit } from "estree-util-visit";

import { run } from "./util/run.js";

const props = { x: "X", "my-key": "KEY", list: ["L0"], poster: "/p.png" };

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

/** produces a figure with a video and a caption, in a link if there is any; like "rehype-image-toolkit" does */
const figure = (caption: string, poster: string) => () => (tree: Root) => {
  const node: Paragraph = {
    type: "paragraph",
    data: { hName: "figure" },
    children: [
      { type: "emphasis", data: { hName: "video", hProperties: { poster } }, children: [] },
      {
        type: "emphasis",
        data: { hName: "figcaption" },
        children: [{ type: "text", value: caption }],
      },
    ],
  };

  const [parent] = tree.children;
  const link = parent.type === "paragraph" ? parent.children[0] : undefined;

  tree.children = [
    link?.type === "link"
      ? {
          type: "paragraph",
          data: { hName: "a", hProperties: { href: link.url } },
          children: [node as unknown as Link],
        }
      : node,
  ];
};

describe.each(output)("figcaption and poster, output is %s", (_, jsx) => {
  const find = async (
    source: string,
    type: string,
    options: Omit<Parameters<typeof run>[1], "jsx" | "props">,
  ) => {
    const elements = await run(source, { jsx, props, ...options });

    return elements.filter((element) => element.type === type)[0];
  };

  // ******************************************
  it.each([
    ["{props.x}", "X"],
    ["cap {props.x} {props.my-key} {props.list[0]}", "cap X KEY L0"],
    ["plain", "plain"],
    ["{two words}", "{two words}"],
  ])("interpolates the caption, %s", async (caption, expected) => {
    const remarkPlugins = [figure(caption, "")];

    for (const format of ["md", "mdx"] as const) {
      for (const source of ["text", "[text](/x)"]) {
        const { text } = await find(source, "figcaption", { format, remarkPlugins });

        expect(text).toBe(expected);
      }
    }
  });

  // ******************************************
  it.each([
    ["{props.poster}", "/p.png"],
    ["/{props.x}.png", "/X.png"],
    ["/%7Bprops.x%7D.png", "/X.png"],
    ["/100%.png", "/100%.png"],
  ])("interpolates the poster, %s", async (poster, expected) => {
    const video = await find("text", "video", { remarkPlugins: [figure("", poster)] });

    expect(video.props.poster).toBe(expected);
  });

  // ******************************************
  it("respects the options", async () => {
    const remarkPlugins = [figure("{props.x}", "{props.x}")];

    const exclude = { figcaption: true, video: "poster" } as const;
    expect((await find("text", "figcaption", { remarkPlugins, exclude })).text).toBe(
      "{props.x}",
    );
    expect((await find("text", "video", { remarkPlugins, exclude })).props.poster).toBe(
      "{props.x}",
    );

    const skipExpression = (expression: Expression) => {
      let found = false;
      visit(expression, (node) => {
        if (node.type === "Identifier" && node.name === "x") found = true;
      });
      return found;
    };
    const skipped = { remarkPlugins, skipExpression };
    expect((await find("text", "figcaption", skipped)).text).toBe("{props.x}");
    expect((await find("text", "video", skipped)).props.poster).toBe("{props.x}");
  });

  // ******************************************
  it("does not touch the caption that is written as JSX in MDX", async () => {
    const source = "<figure><figcaption>{props.x} \\{props.x}</figcaption></figure>";

    expect((await find(source, "figcaption", {})).text).toBe("X {props.x}");
  });
});
