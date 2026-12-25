import { run } from "./util/run.js";

const props = {
  x: "X",
  a: 1,
  b: 5,
  key: "x",
  none: null,
  list: ["L0", "L1"],
  o: { b: { c: "DEEP" }, "my-name": "DASH", "d-1": { e: "NESTED" }, $k: "DOLLAR", _u: "UND" },
  "my-name": "dashed",
  "a-1": "A-1",
  "2024-01": "YEAR",
  fn: (value: unknown = "") => `F${String(value)}`,
};

const output = [
  ["function calls", false],
  ["jsx", true],
] as const;

// [expression, expected value]
const supported: [string, unknown][] = [
  // identifiers and dotted paths
  ["name", "NAME"],
  ["props.x", "X"],
  [" props.x ", "X"],
  ["props.o.b.c", "DEEP"],
  ["props.o.$k", "DOLLAR"],
  ["props.o._u", "UND"],
  // prefix and double braces
  ["any:props.x", "X"],
  ["{props.x}", "X"],
  ["{_:props.x}", "X"],
  // dashed keys
  ["props.o.my-name", "DASH"],
  ["props.o.d-1.e", "NESTED"],
  ["props.a-1", "A-1"],
  ["props.2024-01", "YEAR"],
  ["props.my-name.toUpperCase()", "DASHED"],
  ["props.none ?? props.my-name", "dashed"],
  ["props?.my-name", "dashed"],
  // brackets and optional chaining
  ["props.list[0]", "L0"],
  ["props['x']", "X"],
  ["props.o['my-name']", "DASH"],
  ["props[props.key]", "X"],
  ["props?.x", "X"],
  ["props.none?.x", undefined],
  // calls
  ["props.fn()", "F"],
  ["props.fn('q')", "Fq"],
  ["props.fn(props.x)", "FX"],
  ["props.fn('a.b-c: d')", "Fa.b-c: d"],
  ["props.x.replace(/X.a-z|X/, 'y')", "y"],
  ["props.x.toLowerCase()", "x"],
  // operators
  ["props.none ?? 'x.y-z'", "x.y-z"],
  ["props.none || props.x", "X"],
  ["props.a && props.x", "X"],
  ["props.a + props.b", 6],
  ["props.a - props.b", -4],
  ["count-1", 9],
  ["count - 1", 9],
  ["count - props.a", 9],
  ["1.5-2", -0.5],
  ["!props.a", false],
  ["props.a ? props.x : props.b", "X"],
  ["props.none ? props.x : props.b", 5],
  ["(props.a)", 1],
  // literals
  ["'text'", "text"],
  ["42", 42],
  ["props.x // comment", "X"],
];

const unsupported = [
  "two words",
  " ",
  "my-name",
  "node-name.version",
  "node-name.my-version.x",
  "count-props.a",
  "one, two",
  "a: 1, b: 2",
  "props.list.0",
  "await props.x",
  "class",
  "props.x) + (props.x",
  "'open",
];

describe.each(output)("recma-mdx-interpolate, expressions, output is %s", (_, jsx) => {
  const constants = "export const name = 'NAME';\nexport const count = 10;\n\n";

  // ******************************************
  it.each(supported)("interpolates {%s} in links and images", async (expression, expected) => {
    const braced = `{${expression}}`;
    // URLs and titles are the same in both syntaxes; the title contains no double quote
    const source = `${constants}[t](<${braced}> "${braced}") [t](</p/${braced}/q> "a ${braced} b")\n\n![i](<${braced}> "${braced}")`;

    const elements = await run(source, { jsx, props });
    const [link, mixed] = elements.filter(({ type }) => type === "a");
    const [image] = elements.filter(({ type }) => type === "img");

    expect(link.props).toMatchObject({ href: expected, title: expected });
    expect(mixed.props).toMatchObject({
      href: `/p/${String(expected)}/q`,
      title: `a ${String(expected)} b`,
    });
    expect(image.props).toMatchObject({ src: expected, title: expected });
  });

  // ******************************************
  it.each(supported.filter(([expression]) => !/name$|count|^\{/.test(expression)))(
    "interpolates {%s} in the alt of an image and in the text of a link, format md",
    async (expression, expected) => {
      const elements = await run(`![{${expression}}](/i) [see {${expression}}!](/x)`, {
        jsx,
        props,
        format: "md",
      });

      expect(elements.find(({ type }) => type === "img")?.props.alt).toBe(expected);
      expect(elements.find(({ type }) => type === "a")?.text).toBe(`see ${String(expected)}!`);
    },
  );

  // ******************************************
  it("interpolates an expression in the alt of an image with a prefix, format mdx", async () => {
    const source =
      "![{{_:props.x}}](/i) ![{{_:props.a ? props.x : props.b}}](/i) ![{{_:props.fn()}} z](/i)";

    const elements = await run(source, { jsx, props });

    expect(elements.filter(({ type }) => type === "img").map(({ props }) => props.alt)).toEqual(
      ["X", "X", "F z"],
    );
  });

  // ******************************************
  it("accepts double quotes and brackets, which are encoded in a URL", async () => {
    const [, link] = await run(`[t](</{props.o["my-name"]}> '{props["x"]}')`, {
      jsx,
      props,
      format: "md",
    }).then((elements) => elements.filter(({ type }) => type !== "fragment"));

    expect(link.props).toMatchObject({ href: "/DASH", title: "X" });
  });

  // ******************************************
  it.each(unsupported)("keeps {%s} as it is", async (text) => {
    const source = `[see {${text}}](</{${text}}> "a {${text}} {props.x}") ![{${text}}](/i "{${text}}")`;

    const elements = await run(source, { jsx, props, format: "md" });
    const link = elements.find(({ type }) => type === "a");
    const image = elements.find(({ type }) => type === "img");

    expect(link?.text).toBe(`see {${text}}`);
    expect(link?.props.title).toBe(`a {${text}} X`);
    expect(link?.props.href).toBe(`/%7B${encodeURI(text)}%7D`);
    expect(image?.props).toMatchObject({ alt: `{${text}}`, title: `{${text}}` });
  });
});
