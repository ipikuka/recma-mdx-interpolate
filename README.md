# recma-mdx-interpolate

**A robust Next.js newsletter `Next.js Weekly` is sponsoring me** 💖
[![NextjsWeekly banner](https://raw.githubusercontent.com/ipikuka/next-mdx-remote-client/main/assets/next-js-weekly.png)](https://nextjsweekly.com/)

A warm thanks 🙌 to [@ErfanEbrahimnia](https://github.com/ErfanEbrahimnia), [@avitorio](https://github.com/avitorio), [@recepkyk](https://github.com/recepkyk), and [@LSeaburg](https://github.com/LSeaburg) for the [support](https://github.com/sponsors/ipikuka) 💖

---

[![npm version][badge-npm-version]][url-npm-package]
[![npm downloads][badge-npm-download]][url-npm-package]
[![publish to npm][badge-publish-to-npm]][url-publish-github-actions]
[![code-coverage][badge-codecov]][url-codecov]
[![type-coverage][badge-type-coverage]][url-github-package]
[![typescript][badge-typescript]][url-typescript]
[![license][badge-license]][url-license]

This package is a **[unified][unified]** (**[recma][recma]**) plugin **that enables interpolation of identifiers wrapped in curly braces within the `alt`, `src`, `href`, and `title` attributes of markdown link and image syntax; and wrapped in special syntax within markdown code fences in MDX/markdown**.

**[unified][unified]** is a project that transforms content with abstract syntax trees (ASTs) using the new parser **[micromark][micromark]**. **[recma][recma]** adds support for producing a javascript code by transforming **[esast][esast]** which stands for Ecma Script Abstract Syntax Tree (AST) that is used in production of compiled source for the **[MDX][MDX]**.

## Installation

This package is suitable for ESM only. In Node.js (version 18+), install with npm:

```bash
npm install recma-mdx-interpolate
```

or

```bash
yarn add recma-mdx-interpolate
```

## Usage

Say we have the following file, `example.mdx`,

```mdx
[{props.email}](mailto:{props.email} "{props.title}")

![{alt}]({src} "{title}")
```

And our module, `example.js`, looks as follows:

```javascript
import { read } from "to-vfile";
import { compile } from "@mdx-js/mdx";
import remarkMdxTolerant from "remark-mdx-tolerant";
import recmaMdxInterpolate from "recma-mdx-interpolate";

main();

async function main() {
  const source = await read("example.mdx");

  const compiledSource = await compile(source, {
    // keeps the curly braces in the alt of an image in MDX
    remarkPlugins: [[remarkMdxTolerant, { keepBracesInImageAlt: true }]],
    recmaPlugins: [recmaMdxInterpolate],
  });

  return String(compiledSource);
}
```

Now, running `node example.js` produces the `compiled source` like below:

```diff
// ...
function _createMdxContent(props) {
  // ...
  return _jsxs(_Fragment, {
    children: [_jsx(_components.p, {
      children: _jsx(_components.a, {
-        href: "mailto:%7Bprops.email%7D",
+        href: `mailto:${props.email}`,
-        title: "{props.title}",
+        title: props.title,
        children: props.email
      })
    }), "\n", _jsx(_components.p, {
      children: _jsx(_components.img, {
-        src: "%7Bsrc%7D",
+        src: src,
-        alt: "{alt}",
+        alt: alt,
-        title: "{title}"
+        title: title,
      })
    })]
  });
}
// ...
```
This is roughly equivalent JSX with:
```js
export default function MDXContent() {
  return (
    <p>
      <a href={`mailto:${props.email}`} title={props.title}>{props.email}</a>
    </p>
    <p>
      <img alt={alt} src={src} title={title} />
    </p>
  )
}
```

## The facts

Normally, interpolation of an identifier (*identifiers wrapped with curly braces, for example `{name}` or `{props.src}`*) within markdown content doesn't work. **The interpolation of an identifier, in other words MDX expressions, is a matter of MDX.**

MDX expressions in some places is not viable since MDX is not a template language. For example, MDX expressions within markdown **link**, **image** and **code fence** syntax doesn't work in MDX. **`recma-mdx-interpolate`** patches that gaps !

**If your integration supports "md" format,** like (`@mdx-js/mdx`, `next-mdx-remote-client` etc.), then **`recma-mdx-interpolate`** can be used for "md" format as well.

### Considerations for Markdown Link Syntax
Syntax: `[text part](href part "title part")`

**Href part** of a markdown link is URI encoded, meaningly curly braces are encoded as `%7B` and `%7D`. The interpolation doesn't work by default. So, **`recma-mdx-interpolate`** handles that part.

**Title part** of a markdown link remains as-is. The interpolation doesn't work by default. So, **`recma-mdx-interpolate`** handles that part as well.

**Text part** of a markdown link is parsed as inline markdown, which means it can be broken into child nodes like `strong`, `emphasis`, `inlineCode`, or plain text. In MDX, these nodes support interpolation by default, so **`recma-mdx-interpolate`** doesn’t need to handle them. In plain markdown (`md`), although the text is also parsed into children, those nodes do not support interpolation by default, so **`recma-mdx-interpolate`** takes care of it.

### Considerations for Markdown Image Syntax
Syntax: `![alt part](src part "title part")`

**Src part** of a markdown image is URI encoded, meaningly curly braces are encoded as `%7B` and `%7D`. The interpolation doesn't work by default. So, **`recma-mdx-interpolate`** handles that part.

**Title part** of a markdown image remains as-is. The interpolation doesn't work by default. So, **`recma-mdx-interpolate`** handles that part as well.

**Alt part** of a markdown image behaves differently in MDX compared to standard markdown:
- In **markdown**, the alt text is treated as plain text, and curly braces `{}` are preserved; so **`recma-mdx-interpolate`** handles the interpolation.
- In **MDX**, however, curly braces are **automatically stripped** from the alt text, so there is no interpolation syntax left to detect. Use the option **`keepBracesInImageAlt`** of **[`remark-mdx-tolerant`](https://github.com/ipikuka/remark-mdx-tolerant)** (version 1.2.0+) to keep them.

#### Interpolation in `alt` part of markdown image in MDX

```javascript
import remarkMdxTolerant from "remark-mdx-tolerant";
import recmaMdxInterpolate from "recma-mdx-interpolate";

await compile(source, {
  remarkPlugins: [[remarkMdxTolerant, { keepBracesInImageAlt: true }]],
  recmaPlugins: [recmaMdxInterpolate],
});
```

Then, the syntax is the same in markdown and MDX:

```md
![{alt}](image.png)
![{props.image.alt}](image.png)
![logo of {props.name}](image.png)
```

##### Without `remark-mdx-tolerant`

There is a workaround with **double curly braces**, since MDX strips only the outer ones:

```md
![{{alt}}](image.png)
![{{_:props.image.alt}}](image.png)
```

An object path needs a **prefix with a colon**, like `_:` or `alt:`. Otherwise, the MDX parser (`acorn`) throws an error, because `{props.image.alt}` in the outer curly braces is not a valid JavaScript object.

The workaround continues to work with `keepBracesInImageAlt` as well.

### Supported expressions in links and images

Any JavaScript expression without curly braces inside is supported in the **href**, **src**, **title** and **alt** parts, and in the **text** part of a link in "md" format:

```md
[text](/{props.path} "{props.title}")
[text](/users/{props.list[0]} "{props.name.toUpperCase()}")
[text](/x "{props.title ?? 'no title'}")
[text](/x "{props.isNew ? 'new' : 'old'}")
[text](/x "{props.version-name}")
```

+ A dashed key is read as a key, not as a subtraction: `{props.version-name}` is `props["version-name"]`. Put spaces around the minus sign for a subtraction: `{props.a - props.b}`.

+ What is not an expression is kept as it is, for example `{two words}`, `{a, b}` and `{ }`. So is a name whose first part has a dash, for example `{my-name}` and `{node-name.version}`.

+ A percent sign is safe everywhere, for example `[100% done](https://example.com "50% off")`. Only the parts in curly braces are decoded in a URL, and the rest of the URL is kept as you write it.

The code fences are stricter, see below.

### Considerations for Markdown Code Fence Syntax

**`recma-mdx-interpolation`** supports interpolation in code fence children (the content of code blocks). By default, code fence interpolation uses double curly braces **`{{ }}`**:

````markdown
```bash
pnpm add @mdx-js/loader@{{ props.version-name }}
```
````

However, if your code fence language already uses **`{{ }}`** syntax, you can customize the interpolation syntax using the **`interpolationSyntaxForCodeFence`** option to avoid conflicts. See the [interpolationSyntaxForCodeFence](#interpolationsyntaxforcodefence) option for details.

**Important:** Code fence interpolation behaves differently from interpolation in other attributes:
+ **Code fences:** Use configurable syntax (default **`{{ }}`**)
+ **Other attributes (href, src, alt, title):** Use single curly braces **`{}`** (cannot be customized)

## When should I use this?

### markdown images and links

If you want to interpolate identifiers within **alt**, **src**, **href**, and **title** attributes of an **image** and **link** constructed with **markdown syntax**, such as:

```markdown
[{props.email}](mailto:{props.email} "{props.title}")

![{alt}]({src} "{title}")
```

Here are some explanations I should emphasise:
+ `recma-mdx-interpolate` works for only **href**/**title** parts of a markdown **link** and **alt**/**src**/**title** parts of a markdown image in "md" and "mdx" format, additionally **text** part of a **link** in "md" format.

+ The **text** part of a **link** *(the children of an anchor)* is already interpolated in MDX, so **`recma-mdx-interpolate`** does not touch it `[{already.interpolated}](...)` if the format is "mdx".

+ The curly braces in the **alt** of an **image** are removed during remark-mdx parsing in MDX (not in markdown format). So you need to use [`remark-mdx-tolerant` with the option `keepBracesInImageAlt`](#interpolation-in-alt-part-of-markdown-image-in-mdx) if the format is "mdx".

+ If you are using a plugin (like **[`rehype-image-toolkit`](https://github.com/ipikuka/rehype-image-toolkit)**) to convert image syntax to video/audio, then **`recma-mdx-interpolate`** also supports **src**/**title** of a `<video>`/`<audio>` elements; **poster** of a `<video>` element; and **src** of a `<source>` element.

+ If the plugin puts the **alt** of an **image** into a `<figcaption>` as well, like `![^{props.caption}](image.png)` with **`rehype-image-toolkit`**, then **`recma-mdx-interpolate`** also supports the **text** of the `<figcaption>`.

### markdown code fences

If you want to interpolate identifiers within **code fence** constructed with **markdown syntax**, such as:

````markdown
```bash
pnpm add @mdx-js/loader@{{props.version}}
```
````

The identifiers can be just a javascript identifier or object notation. **`recma-mdx-interpolate`** can handles them correctly.

```js
{{ name }}
↓
${name}

{{ npm.name }}
↓
${npm.name}

{{ npm.version-name }}
↓
${npm["version-name"]}
```

**`recma-mdx-interpolate`** does not capture invalid javascript identifier or object notation; and keeps the text as it is.

```text
{{ my-name }}
❌ keeps it as it is
{{ my-name }}

{{ node-name.version }}
❌ keeps it as it is
{{ node-name.version }}

{{ loader }} {{ loader-version }}
✅ ❌ captures the first one, and keeps the second as it is
${loader} {{ loader-version }}
```

> [!IMPORTANT]
> You should provide the value of identifiers in your integration (via frontmatter; or `props` in `@mdx-js/mdx`; or `scope` in `next-mdx-remote-client` and `next-mdx-remote` etc).

### The list of the tags and attributes that `recma-mdx-interpolate` processes

|tags              |with "mdx" format                               |with "md" format                               |
|------------------|------------------------------------------------|-----------------------------------------------|
| **`<a> (link)`** | **`href`**, **`title`**                        |**`text (children)`**, **`href`**, **`title`** |
| **`<img>`**      | **`alt`**<sup>*</sup>, **`src`**, **`title`**  |**`alt`**, **`src`**, **`title`**              |
| **`<video>`**    | **`poster`**, **`src`**, **`title`**           |**`poster`**, **`src`**, **`title`**           |
| **`<audio>`**    | **`src`**, **`title`**                         |**`src`**, **`title`**                         |
| **`<source>`**   | **`src`**                                      |**`src`**                                      |
| **`<figcaption>`** | **`text (children)`**<sup>***</sup>          |**`text (children)`**                          |
| **`<code>`**     | **`content (children)`**<sup>**</sup>          |**`content (children)`**<sup>**</sup>          |

*Note `*`: works with the option `keepBracesInImageAlt` of `remark-mdx-tolerant`, or with [a workaround](#without-remark-mdx-tolerant).*

*Note `**`: works with a special syntax apart from single curly braces*

*Note `***`: works if the caption is produced by a plugin; MDX already handles `<figcaption>{props.caption}</figcaption>` that you write.*

### `recma-mdx-interpolate` supports html in markdown

**It supports html syntax besides** markdown syntax for **link** and **image** and **code fence** in markdown contents. In MDX, the plugin doesn't touch these html syntax (actually MdxJsx elements) due to mdx parser handles interpolations already.

```markdown
<a href={link.href} title={link.title}>{link.text}</a>
<img src={image.src} alt={image.alt} title={image.title}>
<pre><code className="language-bash">
  pnpm add {{name}}@{{node.version}} /* {{node.version-name}} */
</code></pre>
```

As you pay attention, there is no self-closing slash in `<img>` element above. Because there is no need self-closing slash for self-closable html elements in markdown (`md`) format, and of course in HTML5 standard. But, if you want to put a self-closing slash, put a space before it. Otherwise, the plugin infers that the self-closing slash belongs to the last attribute value, and produce unneccesary "/" in the value of the last attribute.

```markdown
<img src={image.src} alt={image.alt} title={image.title}>  it is okey
<img src={image.src} alt={image.alt} title={image.title} /> it is okey
<img src={image.src} alt={image.alt} title={image.title}/> it is okey but the plugin infers "/" belongs the title.
```

## Options

All options are optional and have default values.

```typescript
export type InterpolateOptions = {
  disable?: boolean;
  exclude?: Partial<Record<"a" | "img" | "video" | "audio" | "source" | "figcaption" | "code", string | string[] | true>>
  interpolationSyntaxForCodeFence?: string;
  strict?: boolean;
  skipExpression?: (expression: Expression) => boolean; // "Expression" is from "estree"
};
```

### disable

It is a **boolean** option to disable the plugin completely.

It is `false` by default.

It could be useful if you want the plugin NOT to work when the format is not "mdx".

```javascript
use(recmaMdxInterpolate, { disable: format !== "mdx" } as InterpolateOptions);
```

### exclude

It is an **object** option to exlude some tags and attributes. 

Default is empty object `{}` meaningly there is no excluded tags and attributes, all targets is going to be processed.

```javascript
use(recmaMdxInterpolate, { exclude: {a: true} } as InterpolateOptions);
```
Now, the links *(anchor `<a>`)* will be excluded from processing.

```javascript
use(recmaMdxInterpolate, { exclude: {img: ["src"]} } as InterpolateOptions);
```
Now, the `src` attribute of images will be excluded from processing.

### interpolationSyntaxForCodeFence

It is a **string** option to customize the interpolation syntax used in code fences only.

Default is `"{{"` (double curly braces).

> **Note:** This option affects **only code fences** (`<code>` elements). For all other `image` and `link` attributes (`href`, `src`, `alt`, `title`), the interpolation syntax is single curly braces `{}` and cannot be customized.

**Why use this option?**

Some code fence languages have their own syntax that conflicts with **`{{ }}`**. By setting a different opening syntax, the plugin automatically mirrors it for the closing syntax:
- `{{` mirrors to `}}`
- `[[` mirrors to `]]`
- `<<:` mirrors to `:>>`
- `{%` mirrors to `%}`

This intelligent mirroring allows flexibility while keeping the configuration simple.

**Examples:**

```javascript
// Default behavior - uses {{ and }}
use(recmaMdxInterpolate);

// Custom syntax using angle brackets with colon
use(recmaMdxInterpolate, { interpolationSyntaxForCodeFence: "<<:" });
```
Now you can write in code fences, accordingly:

````markdown
```bash
pnpm add @mdx-js/loader@{{props.version}}
```

```bash
pnpm add @mdx-js/loader@<<:props.version:>>
```
````

### strict

It is a **boolean** option to enforce strict interpolation syntax (only in code fences).

It is `false` by default.

It could be useful if you want to avoid accidental interpolation and require expressions to appear exactly between the delimiters without surrounding whitespace. When `strict` is enabled, the expression must not contain leading or trailing whitespace inside the delimiters.

```javascript
use(recmaMdxInterpolate, { strict: true } as InterpolateOptions);
```

Now, the plugin is going to behave:
```md
## valid examples
+ {{name}}
+ {{props.version}}
+ {{npm.version-name}}

## Invalid examples (will not be captured)
+ {{ name }}
+ {{ name}}
+ {{name }}
+ {{ props.version }}
+ {{ props.version}}
+ {{props.version }}
```

### skipExpression

It is a **function** option to decide which expressions are not interpolated. It gets the parsed expression, an [estree](https://github.com/estree/estree) node, just before it becomes code. If it returns `true`, the expression is kept as text.

It is `undefined` by default, meaningly all expressions are interpolated.

It is called for each expression in all tags, including code fences.

It is useful if you don't trust the content. A plugin like **[`remark-mdx-remove-expressions`](https://github.com/ipikuka/remark-mdx-remove-expressions)** removes the dangerous MDX expressions, but it does not see the ones in the parts of a link or an image, since they are texts for MDX. Give its function `isDangerousExpression` (version 1.2.0+) to this option:

```javascript
import remarkMdxRemoveExpressions, {
  isDangerousExpression,
} from "remark-mdx-remove-expressions";
import recmaMdxInterpolate from "recma-mdx-interpolate";

await compile(source, {
  remarkPlugins: [[remarkMdxRemoveExpressions, { onlyDangerousExpressions: true }]],
  recmaPlugins: [[recmaMdxInterpolate, { skipExpression: isDangerousExpression }]],
});
```

Now, the title in `[text](/x "{process.env.KEY}")` stays as `{process.env.KEY}`.

## Syntax tree

This plugin only modifies the ESAST (Ecma Script Abstract Syntax Tree) as explained.

## Types

This package is fully typed with [TypeScript][url-typescript]. The plugin options is exported as `InterpolateOptions`.

## Compatibility

This plugin works with `unified` version 6+. It is compatible with `mdx` version 3+.

## Security

Use of **`recma-mdx-interpolate`** does not involve user content so there are no openings for cross-site scripting (XSS) attacks.

## My Plugins

I like to contribute the Unified / Remark / MDX ecosystem, so I recommend you to have a look my plugins.

### Support My Work ([become a sponsor](https://github.com/sponsors/ipikuka) 🚀)

If you find **`recma-mdx-interpolate`** or any of my projects is useful and helpful, please consider supporting my work. Your sponsorship means a lot to me and keeps these projects alive and updated! 💖

My sponsors are going to be featured at the very top of the page and proudly displayed on my [Sponsor Wall](https://github.com/sponsors/ipikuka).

Thank you for supporting open source! 🙌

### My Remark Plugins

- [`remark-flexible-code-titles`](https://www.npmjs.com/package/remark-flexible-code-titles)
  – Remark plugin to add titles or/and containers for the code blocks with customizable properties
- [`remark-flexible-containers`](https://www.npmjs.com/package/remark-flexible-containers)
  – Remark plugin to add custom containers with customizable properties in markdown
- [`remark-flexible-paragraphs`](https://www.npmjs.com/package/remark-flexible-paragraphs)
  – Remark plugin to add custom paragraphs with customizable properties in markdown
- [`remark-flexible-markers`](https://www.npmjs.com/package/remark-flexible-markers)
  – Remark plugin to add custom `mark` element with customizable properties in markdown
- [`remark-flexible-toc`](https://www.npmjs.com/package/remark-flexible-toc)
  – Remark plugin to expose the table of contents via `vfile.data` or via an option reference
- [`remark-ins`](https://www.npmjs.com/package/remark-ins)
  – Remark plugin to add `ins` element in markdown
- [`remark-underline-u`](https://www.npmjs.com/package/remark-underline-u)
  – Remark plugin to add `u` element in markdown
- [`remark-guillemets`](https://www.npmjs.com/package/remark-guillemets)
  – Remark plugin to turn paired `<<` `>>` into guillemets `«` `»` with a customizable inner space, the same way in markdown and MDX
- [`remark-mdx-tolerant`](https://www.npmjs.com/package/remark-mdx-tolerant)
  – Remark plugin to tolerate the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`), the unclosed `<br>` and `<hr>`, and optionally the custom id `{#id}` in MDX, instead of throwing an error
- [`remark-mdx-remove-esm`](https://www.npmjs.com/package/remark-mdx-remove-esm)
  – Remark plugin to remove import and/or export statements (mdxjsEsm)
- [`remark-mdx-remove-expressions`](https://www.npmjs.com/package/remark-mdx-remove-expressions)
  – Remark plugin to remove MDX expressions within curlybraces {} in MDX content

### My Rehype Plugins

- [`rehype-pre-language`](https://www.npmjs.com/package/rehype-pre-language)
  – Rehype plugin to add language information as a property to `pre` element
- [`rehype-code-meta`](https://www.npmjs.com/package/rehype-code-meta)
  – Rehype plugin to copy `code.data.meta` to `code.properties.metastring`
- [`rehype-highlight-code-lines`](https://www.npmjs.com/package/rehype-highlight-code-lines)
  – Rehype plugin to add line numbers to code blocks and allow highlighting of desired code lines
- [`rehype-image-toolkit`](https://www.npmjs.com/package/rehype-image-toolkit)
  – Rehype plugin to enhance Markdown image syntax `![]()` and Markdown/MDX media elements (`<img>`, `<audio>`, `<video>`) by auto-linking bracketed or parenthesized image URLs, wrapping them in `<figure>` with optional captions, unwrapping images/videos/audio from paragraph, parsing directives in title for styling and adding attributes, and dynamically converting images into `<video>` or `<audio>` elements based on file extension.
- [`rehype-flexible-slug`](https://www.npmjs.com/package/rehype-flexible-slug)
  – Rehype plugin to add IDs to headings with customizable prefixes
- [`rehype-flexible-toc`](https://www.npmjs.com/package/rehype-flexible-toc)
  – Rehype plugin to expose the table of contents via `vfile.data` or via an option reference

### My Recma Plugins

- [`recma-mdx-escape-missing-components`](https://www.npmjs.com/package/recma-mdx-escape-missing-components)
  – Recma plugin to set the default value `() => null` for the Components in MDX in case of missing or not provided so as not to throw an error
- [`recma-mdx-html-override`](https://www.npmjs.com/package/recma-mdx-html-override)
  – Recma plugin to allow selected raw HTML elements to be overridden via MDX components.
- [`recma-mdx-interpolate`](https://www.npmjs.com/package/recma-mdx-interpolate)
  – Recma plugin to enable interpolation of identifiers wrapped in curly braces within the `alt`, `src`, `href`, and `title` attributes of markdown link and image syntax in MDX.
- [`recma-mdx-change-props`](https://www.npmjs.com/package/recma-mdx-change-props)
  – Recma plugin to change the `props` parameter into the `_props` in the `function _createMdxContent(props) {/* */}` in the compiled source in order to be able to use `{props.foo}` like expressions. It is useful for the `next-mdx-remote` or `next-mdx-remote-client` users in `nextjs` applications.
- [`recma-mdx-change-imports`](https://www.npmjs.com/package/recma-mdx-change-imports)
  – Recma plugin to convert import declarations for assets and media with relative links into variable declarations with string URLs, enabling direct asset URL resolution in compiled MDX.
- [`recma-mdx-import-media`](https://www.npmjs.com/package/recma-mdx-import-media)
  – Recma plugin to turn media relative paths into import declarations for both markdown and html syntax in MDX.
- [`recma-mdx-import-react`](https://www.npmjs.com/package/recma-mdx-import-react)
  – Recma plugin to ensure getting `React` instance from the arguments and to make the runtime props `{React, jsx, jsxs, jsxDEV, Fragment}` is available in the dynamically imported components in the compiled source of MDX.
- [`recma-mdx-share-react`](https://www.npmjs.com/package/recma-mdx-share-react)
  – Recma plugin to share the React instance of the page with the components that MDX imports, so that they can use hooks and JSX.

### My Utilities and Unified Plugins

I also build low-level utilities and plugins for the Unified ecosystem that can be used across Remark, Rehype, Recma, and other unist-based abstract syntax trees (ASTs).

- [`unified-log-tree`](https://www.npmjs.com/package/unified-log-tree)
  – Unified plugin to log abstract syntax trees (ASTs) for debugging without mutating.
- [`unified-ast-transform`](https://www.npmjs.com/package/unified-ast-transform)
  – Utility to transform syntax trees with Unified-compatible transformers, without a processor.
- [`unified-mdx-expression-values`](https://www.npmjs.com/package/unified-mdx-expression-values)
  – Unified plugin wrapper to show the values of MDX expressions to the remark or rehype plugin it wraps, and to restore the expressions afterwards.
- [`unist-util-find-between`](https://www.npmjs.com/package/unist-util-find-between)
  – Unist utility to find the nodes between two nodes.
- [`hast-util-compose`](https://www.npmjs.com/package/hast-util-compose)
  – Hast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-compose`](https://www.npmjs.com/package/mdast-util-compose)
  – Mdast utility to compose multiple independent trees into a single mutable tree without mutating the original trees.
- [`mdast-util-mdx-tolerant`](https://www.npmjs.com/package/mdast-util-mdx-tolerant)
  – Mdast utility to turn the tolerated MDX tokens into text and JSX element nodes, for `micromark-extension-mdx-tolerant`.
- [`micromark-extension-mdx-tolerant`](https://www.npmjs.com/package/micromark-extension-mdx-tolerant)
  – Micromark extension to parse the `<` sequences that can never be JSX (`<<`, `<=`, `<-`, `<3`) as text, the unclosed `<br>` and `<hr>` as JSX elements, and optionally the custom id `{#id}` as text in MDX.

## License

[MIT License](./LICENSE) © ipikuka

[unified]: https://github.com/unifiedjs/unified
[micromark]: https://github.com/micromark/micromark
[recma]: https://mdxjs.com/docs/extending-mdx/#list-of-plugins
[esast]: https://github.com/syntax-tree/esast
[estree]: https://github.com/estree/estree
[MDX]: https://mdxjs.com/

[badge-npm-version]: https://img.shields.io/npm/v/recma-mdx-interpolate
[badge-npm-download]:https://img.shields.io/npm/dt/recma-mdx-interpolate
[url-npm-package]: https://www.npmjs.com/package/recma-mdx-interpolate
[url-github-package]: https://github.com/ipikuka/recma-mdx-interpolate

[badge-license]: https://img.shields.io/github/license/ipikuka/recma-mdx-interpolate
[url-license]: https://github.com/ipikuka/recma-mdx-interpolate/blob/main/LICENSE

[badge-publish-to-npm]: https://github.com/ipikuka/recma-mdx-interpolate/actions/workflows/publish.yml/badge.svg
[url-publish-github-actions]: https://github.com/ipikuka/recma-mdx-interpolate/actions/workflows/publish.yml

[badge-typescript]: https://img.shields.io/npm/types/recma-mdx-interpolate
[url-typescript]: https://www.typescriptlang.org/

[badge-codecov]: https://codecov.io/gh/ipikuka/recma-mdx-interpolate/graph/badge.svg?token=f5Vlb1riGO
[url-codecov]: https://codecov.io/gh/ipikuka/recma-mdx-interpolate

[badge-type-coverage]: https://img.shields.io/badge/dynamic/json.svg?label=type-coverage&prefix=%E2%89%A5&suffix=%&query=$.typeCoverage.atLeast&uri=https%3A%2F%2Fraw.githubusercontent.com%2Fipikuka%2Frecma-mdx-interpolate%2Fmaster%2Fpackage.json
