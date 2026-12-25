import { run } from "./util/run.js";

const props = {
  x: "X",
  y: "Y",
  src: "/s.png",
  title: "T",
  fn: () => "F",
  pass: () => "P",
};

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

describe.each(output)("recma-mdx-interpolate, robustness, output is %s", (_, jsx) => {
  const find = async (source: string, type: string, format: "md" | "mdx" = "mdx") =>
    (await run(source, { jsx, props, format })).filter((element) => element.type === type);

  // ******************************************
  it.each(["md", "mdx"] as const)(
    "keeps a percent sign as it is, format %s",
    async (format) => {
      const [text] = await find("[100% done](https://example.com)", "a", format);
      expect(text.text).toBe("100% done");

      const [title] = await find('[t](https://example.com "50% off")', "a", format);
      expect(title.props.title).toBe("50% off");

      const [href] = await find("[t](https://example.com/%E0%A4%A)", "a", format);
      expect(href.props.href).toBe("https://example.com/%E0%A4%25A");

      const [image] = await find('![100% sure](/%E0.png "5%")', "img", format);
      expect(image.props).toMatchObject({ alt: "100% sure", src: "/%E0.png", title: "5%" });
    },
  );

  // ******************************************
  it("interpolates next to a percent sign", async () => {
    const [link] = await find('[100% {props.x}](/%E0/{props.y} "5% {props.title}")', "a");

    expect(link.text).toBe("100% X");
    expect(link.props).toMatchObject({ href: "/%E0/Y", title: "5% T" });
  });

  // ******************************************
  it("keeps the encoded parts of a URL as they are", async () => {
    const encoded = "/a%20b/%23/%2F/%25/%60/%C3%BC/";
    const [link] = await find(`[t](${encoded}{props.y}?q=%20)`, "a");

    expect(link.props.href).toBe(`${encoded}Y?q=%20`);
  });

  // ******************************************
  it("keeps a braced part which can not be decoded", async () => {
    const [link] = await find("[t](/%7Ba%E0%7D/{props.y})", "a");
    expect(link.props.href).toBe("/%7Ba%E0%7D/Y");
  });

  // ******************************************
  it("interpolates the parts of links and images together", async () => {
    const [link] = await find("[{props.x}](https://example.com/{props.y})", "a");
    expect(link.text).toBe("X");
    expect(link.props.href).toBe("https://example.com/Y");

    const [image] = await find('![{{x:props.x}}]({props.src} "{props.title}")', "img");
    expect(image.props).toMatchObject({ alt: "X", src: "/s.png", title: "T" });
  });

  // ******************************************
  it("interpolates an image in a link", async () => {
    const [image] = await find("[![{{x:props.x}}](/a%20b/{props.y})](/{props.y})", "img");
    expect(image.props).toMatchObject({ alt: "X", src: "/a%20b/Y" });
  });

  // ******************************************
  it("accepts the calls without arguments, or with a component", async () => {
    const [paragraph] = await find(
      "a {props.fn()} {new Date(0).getTime()} {(() => 1)()} {props.pass(_components.a)} [t](/x)",
      "p",
    );
    expect(paragraph.text).toBe("a F 0 1 P t");
  });

  // ******************************************
  it.each(["md", "mdx"] as const)("interpolates each code fence, format %s", async (format) => {
    const fence = (name: string) => `\`\`\`js\n${name} {{props.x}}\n\`\`\``;
    const source = [fence("A"), fence("B"), fence("C"), "`D {{props.x}}`"].join("\n\n");

    const codes = await find(source, "code", format);
    expect(codes.map(({ text }) => text)).toEqual(["A X\n", "B X\n", "C X\n", "D X"]);
  });

  // ******************************************
  it("does not support the expressions in code fences", async () => {
    const [code] = await find("`{{props.fn()}} {{props.a ? 1 : 2}} {{two words}}`", "code");
    expect(code.text).toBe("{{props.fn()}} {{props.a ? 1 : 2}} {{two words}}");
  });

  // ******************************************
  it("keeps backticks, backslashes and dollar signs in the static text", async () => {
    const [link] = await find('[t](/x "a `b` C:\\\\new ${props.x} $")', "a");
    expect(link.props.title).toBe("a `b` C:\\new $X $");

    const [code] = await find("```js\n`a` \\n ${b} {{props.x}}\n```", "code");
    expect(code.text).toBe("`a` \\n ${b} X\n");
  });
});
