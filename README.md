# @nera-static/test-utils

[![Test](https://github.com/seebaermichi/nera-test-utils/actions/workflows/test.yml/badge.svg)](https://github.com/seebaermichi/nera-test-utils/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/@nera-static/test-utils)](https://www.npmjs.com/package/@nera-static/test-utils)

The shared test helpers, test suites and the canonical vitest config for the [Nera](https://github.com/seebaermichi/nera) static site generator's plugins, themes, starters and tools. Every Nera repo tests the same way with it: a throwaway site in a temp directory, built by the real engine, checked with the same readers, and the same standard cases for template publishing and theme contracts.

📖 **Documentation:** [nera.js.org](https://nera.js.org) · **Style guide:** [nera.js.org/docs/style-guide](https://nera.js.org/docs/style-guide/)

It is a **devDependency only**. Nothing a plugin, theme, starter or site ships at runtime may import it.

## 🚀 Installation

```bash
npm install --save-dev @nera-static/test-utils vitest
```

Add the engine or the CLI only when your tests need them:

```bash
npm install --save-dev @nera-static/core   # buildSite, parseYaml, loadYaml, frontmatter, the theme suites that read YAML
npm install --save-dev @nera-static/nera   # nera(), scaffoldStarter, expectCleanBuild, buildVariants, themeGlobalSetup
```

| Peer dependency | Range | Needed by |
|---|---|---|
| `vitest` | `^5.0.0` | everything (required) |
| `@nera-static/core` | `^4.15.0` (optional) | `buildSite`, `parseYaml`, `loadYaml`, `frontmatter`, `contractSuite`, `tokensSuite`, `cmsSuite` |
| `@nera-static/nera` | `^1.11.0` (optional) | `nera`, `scaffoldStarter`, `expectCleanBuild`, `buildVariants`, `themeGlobalSetup`, `expectSameBuildWithout` |
| `sharp` | `^0.35.0` (optional) | `downscalePhotos` (`@nera-static/test-utils/photos` only) |

No module imports core, the CLI or sharp when it is loaded: a helper that needs one resolves it on its first call, from where npm installed it beside this package, and names the install command when it is missing. The YAML helpers use **core's own `yaml` package**, so a test parses exactly as the build does.

Runtime dependencies: [`parse5`](https://parse5.js.org/) and [`css-select`](https://github.com/fb55/css-select) with their companions `parse5-htmlparser2-tree-adapter` and `domutils`, for `$` and `jsonLd`, because they need a real HTML parser (attributes in any order, nested markup), which the regular-expression readers below deliberately are not; and [`@nera-static/plugin-utils`](https://www.npmjs.com/package/@nera-static/plugin-utils) `^1.8.0`, whose `isPlainObject` and `escapeRegExp` the option checks and suites use, and whose `FRONTMATTER_OPTIONS` and `splitFrontmatter` `frontmatter` uses, so the fleet's generic helpers exist once. An option documented as an object must be a plain one (a literal, parsed YAML or `Object.create(null)`); a `Map` or a class instance throws like any other wrong value.

Requires Node.js 22.12.0 or later, like `@nera-static/core`, `@nera-static/nera` and `@nera-static/validate`. ESM only.

## Entry points

| Import | Holds |
|---|---|
| `@nera-static/test-utils` | the helpers and `publishTemplateSuite` |
| `@nera-static/test-utils/theme` | fixture mirrors, variant builds and their edits, the theme `globalSetup` and the six theme suites |
| `@nera-static/test-utils/vitest` | `neraConfig`, the canonical vitest config |
| `@nera-static/test-utils/photos` | `downscalePhotos`, the sample photographs a starter ships |
| `@nera-static/test-utils/cms` | `cmsSuite` and `expectSameBuildWithout`, for a starter's `config/cms.yaml` |

## ⚙️ The vitest config

```js
// vitest.config.js
import { neraConfig } from '@nera-static/test-utils/vitest'

export default neraConfig()
```

`neraConfig(test = {})` returns `defineConfig({ test })` with the canonical `test` block, `CANONICAL_TEST` (also exported):

```js
{
    include: ['test/**/*.test.js'],
    environment: 'node',
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
}
```

The keys you pass are merged over it, shallowly: a key you pass replaces the canonical value. Only add what the repo needs, with a comment saying why:

```js
export default neraConfig({
    // every test builds a site with the real CLI
    testTimeout: 60000,
    globalSetup: ['test/global-setup.js'],
})
```

Anything but a plain object throws a `TypeError`. `restoreMocks` is what puts `captureConsole` and `useSiteCwd` back after each test, so keep it.

## 🧰 Helpers

All from `@nera-static/test-utils`. Every helper checks its arguments and throws a message that says what it got and what to pass.

### Files

#### `tempDir(prefix = 'nera-test-')` → `string`

A fresh directory under `os.tmpdir()`, as its real path (`/private/var/…` on macOS, so it agrees with `process.cwd()` inside it). Removed after the test file, in an `afterAll` registered when the package loads. The prefix must not contain a path separator.

-   Called outside a test file (a `globalSetup`, a script), the directory is **not** removed; remove it in your teardown.
-   With `isolate: false` in the vitest config only the first test file's directories are removed.

#### `writeFiles(root, files)` → `root`

Writes `{ 'relative/path': content }` below the absolute `root`, creating parent directories. `content` is a string or a `Buffer`/`Uint8Array`; `null` removes the file or directory at that path (no error when it is already gone). A path that leaves `root` throws.

#### `listFiles(dir, extensions?)` → `string[]`

Every file below `dir`, recursively, as sorted relative paths with `/` separators on every platform. `extensions` (`['.html', '.css']`) keeps only those; without it, all files.

#### `captureConsole(method)` → `() => string[]`

Silences `console[method]` (`'log'`, `'info'`, `'warn'`, `'error'` or `'debug'`) with a `vi.spyOn` and returns a function giving the lines written so far, each call's arguments joined with a space (`console.warn('⚠️ x:', 'msg')` → `'⚠️ x: msg'`). Restored after the test by `restoreMocks`.

### YAML

These need `@nera-static/core` and use its `yaml` package.

#### `parseYaml(text)` → `unknown`

Parses YAML text as core reads `config/*.yaml`. `null` for an empty document.

#### `loadYaml(file)` → `unknown`

Reads and parses a YAML file. A parse error names the file.

#### `frontmatter(file)` → `object`

A Markdown page's frontmatter, found and parsed as core does: the block between a `---` first line and the next `---` line (or the end of the file), with core's options (unquoted dates become `Date` objects, `<<` merge keys work, a repeated key takes the last value). Fence rule and options are `splitFrontmatter` and `FRONTMATTER_OPTIONS` from `@nera-static/plugin-utils/frontmatter`, the parser is core's `yaml`. `{}` when the page has none. A parse error names the file.

### Sites

#### `makeSite({ files = {}, plugins = {} } = {})` → `string`

A throwaway Nera site in a `tempDir`, removed after the test file. It starts with:

| File | Content |
|---|---|
| `package.json` | `{ "name": "demo", "private": true, "type": "module" }` |
| `config/app.yaml` | `name: Demo`, `lang: en`, `origin: https://example.com/` |
| `views/layout.pug` | a page that renders `content` into `main` |

There is no default page: name your pages in `files`. `files` adds to the defaults or replaces them; `null` removes one. Each `plugins` entry `{ name: entryFile }` (an absolute path to an existing file) becomes the local plugin `plugins/<name>/index.js`, re-exporting your entry file, so core loads the plugin under test the way a site loads its own plugins.

```js
import path from 'node:path'
import { beforeAll, expect, it } from 'vitest'
import { buildSite, makeSite, readPublic } from '@nera-static/test-utils'

const ENTRY = path.resolve(import.meta.dirname, '../index.js')
let site
let result

beforeAll(async () => {
    site = makeSite({
        plugins: { sitemap: ENTRY },
        files: { 'pages/index.md': '---\nlayout: layout.pug\n---\n# Home\n' },
    })
    result = await buildSite(site)
})

it('lists the home page', () => {
    expect(readPublic(site, 'sitemap.xml')).toContain('<loc>https://example.com/index.html</loc>')
    expect(result.warnings).toEqual([])
})
```

#### `folders(root)` → `{ config, pages, views, assets, dist, plugins }`

The absolute folders core's `run()` takes for the site at `root`, as `nera build` passes them (`dist` is `public/`).

#### `buildSite(root)` → `Promise<{ warnings: string[], logs: string[] }>`

Builds the site with core's real `run()`, from inside `root` the way `nera build` runs it (plugins read their config relative to `process.cwd()`). `console.log` and `console.warn` are silenced and collected, each call's arguments joined with a space; `console.error` passes through. The working directory and the console are restored even when the build throws, and a test's own `captureConsole` is left untouched.

It changes the working directory, so it needs vitest's default `forks` pool; under `pool: 'threads'` it throws a message saying so.

#### `useSiteCwd(files = {})` → `string`

For unit tests of a hook that reads `config/<name>.yaml`: writes `files` into a fresh `tempDir` (no defaults) and points `process.cwd()` at it with a `vi.spyOn`. The real working directory never changes. Valid for one test: call it inside the test or in `beforeEach`.

```js
it('reads the output from the config', () => {
    useSiteCwd({ 'config/sitemap.yaml': 'output: map.xml\n' })
    expect(readConfig().output).toBe('map.xml')
})
```

#### `readPublic(root, rel)` → `string`

A built file below the site's `public/`. A missing file throws, listing what the build wrote, or saying the site was never built.

### HTML

Core beautifies the HTML it writes, so the regular-expression readers are enough for attribute-level checks; `$` and `jsonLd` parse.

| Export | Returns |
|---|---|
| `pages(publicDir)` | every `.html` file below `publicDir` as `{ file, html }`, sorted by path, `file` `/`-separated |
| `page(publicDir, file)` | one built page's HTML |
| `countTags(html, name)` | the number of opening `<name>` tags (`<h1>` and `<h1 class="…">`, not `<h1x>`) |
| `tags(html, name)` | each opening `<name>` tag's attribute string (`' class="a"'`, `''` for a bare tag) |
| `attr(attrs, name)` | one attribute's value from such a string, `undefined` when it is missing |
| `elementByClass(html, tag, className)` | the inner HTML of the first `<tag>` with `className` among its classes (nested tags of the same name included), `undefined` when there is none |
| `stripTags(html)` | the text: tags removed, whitespace collapsed to single spaces |
| `$(html)` | the page, to select in with CSS (since 1.6.0 without `cheerio`, whose names it keeps): `const doc = $(html)`, then `doc(selector)`, `doc(selector, context)`, `doc(node)`, `doc.html()`, `doc.html(selection)`, `doc.text()`, `doc.root()`. A selection has `length`, `get`, `toArray`, `eq`, `first`, `last`, `slice`, `each`, `map`, `filter`, `not`, `is`, `find`, `children`, `parent`, `prev`, `next`, `closest`, `add`, `attr(name)`, `attr()`, `hasClass`, `text`, `html`, and two that change the page: `text(value)` and `removeAttr(name)` |
| `jsonLd(html)` | every `<script type="application/ld+json">` block, parsed, in document order; a block that is not valid JSON throws with its number and start |

### Colour contrast

| Export | Returns |
|---|---|
| `luminance(hex)` | the WCAG 2.2 relative luminance of a `#rrggbb` colour (either case), 0 to 1 |
| `contrast(a, b)` | the contrast ratio of two `#rrggbb` colours, in either order, 1 to 21 (text needs 4.5, large text 3) |

Short forms (`#fff`) and colour names throw; write them out. The sRGB threshold is the current 0.04045; the older 0.03928 gives the same result for every 8-bit colour.

### The CLI

These need `@nera-static/nera`.

#### `nera(cwd, args, { root = cwd } = {})` → `Promise<{ code, stdout, stderr }>`

Runs the installed `nera` CLI with `args` (`['build', '--check']`) in the existing absolute directory `cwd`, without colours (`NO_COLOR=1`, `FORCE_COLOR=0`). It never rejects on a non-zero exit: the exit code is part of the result. The CLI is the one installed for `root`, found from there upwards as Node resolves a package; pass your repo root when `cwd` has no `node_modules` of its own. A `root` whose own `package.json` is `@nera-static/nera` (the CLI repo testing itself) runs that repo's `bin.nera` instead, so `nera(cwd, args, { root: repoRoot })` there runs the code under test.

#### `scaffoldStarter(repoRoot, name, args = [])` → `Promise<string>`

For a starter repo: runs `nera new <name> --starter <repoRoot> --yes --no-install ...args` (offline) in a fresh `tempDir` and links `repoRoot/node_modules` into the new site, so it builds with the CLI, theme and plugins the repo installed. Returns the site root. A failing `nera new` throws with both output streams. From a `globalSetup`, remove `path.dirname(site)` in the teardown.

```js
const site = await scaffoldStarter(ROOT, 'bakery', ['--name', 'Brot & Zeit', '--lang', 'de'])
```

#### `expectCleanBuild(site, options = {})` → `Promise<void>`

Asserts that the site builds, checks and validates clean: `nera build --check` and `nera validate` exit 0 and print "No problems found", their `--json` forms report `{ ok: true, results: [] }`, and neither stdout nor stderr holds a warning, a deprecation, an error mark (`⚠`, `❌`) or "Views folder not found". Each failure names the command, the site and its full output. `options` (`{ root }`) goes to `nera()`.

#### `STRICT_VALIDATE`

A `config/validate.yaml` that sets every output rule to `error` and names the English imprint (`/imprint.html`) and privacy (`/privacy.html`) pages. Write it into a site before `expectCleanBuild(site)` to prove the site stays clean under the strictest settings:

```js
fs.writeFileSync(path.join(site, 'config/validate.yaml'), STRICT_VALIDATE)
await expectCleanBuild(site)
```

## 📦 `publishTemplateSuite`

For a plugin that ships templates and an `npm run publish-template` script. One call replaces the whole `test/publish-template.test.js`:

```js
// test/publish-template.test.js
import path from 'node:path'
import { publishTemplateSuite } from '@nera-static/test-utils'

publishTemplateSuite({
    root: path.resolve(import.meta.dirname, '..'),
    pluginName: 'plugin-probe',
    templates: ['probe.pug'],
    assets: [{ from: 'views/probe.js', to: 'js/probe.js' }],
})
```

| Option | Default | Meaning |
|---|---|---|
| `root` | (required) | absolute root of the plugin repo |
| `pluginName` | (required) | the vendor folder: templates land in `views/vendor/<pluginName>/` |
| `templates` | (required) | the published templates, relative to `<root>/views/`, at least one |
| `assets` | `[]` | `{ from, to }` files the bin copies into the site's assets folder: `from` relative to `root`, `to` relative to the assets folder |
| `bin` | `'bin/publish-template.js'` | the script `npm run publish-template` runs, relative to `root` |

It registers `describe('publish-template')` with one test per case. Each runs the real bin (`node <bin>`) in a fresh temporary Nera project:

1.  publishes every template to `views/vendor/<pluginName>`, byte for byte (a listed template missing from `views/` fails too);
2.  skips existing templates without `--force` (exit 0, the site's copies untouched);
3.  overwrites existing templates with `--force`;
4.  refuses to publish outside a Nera project (a `package.json` without `config/app.yaml` and `pages/`, run with `--force`): a non-zero exit and no file written;
5.  publishes into `theme/` on a themed site (templates under `theme/views/vendor/…`, assets under `theme/assets/…`, nothing new in the root `views/` or `assets/`).

Each `assets` entry adds three: copies it to `assets/<to>`, skips an existing copy, overwrites it with `--force`. Bad options throw when the suite is registered. A bin that publishes through `publishTemplates` and `publishAsset` of `@nera-static/plugin-utils` 1.5.0 or later and passes `force: process.argv.includes('--force')` to them passes every case.

## 🎨 Themes (`@nera-static/test-utils/theme`)

A theme repo tests a committed fixture site (`test/site/`, with `theme: ../..`), built in several variants once per run.

### Fixture builds

#### `mirrorFixture({ root, name, mutate, fixture = 'test/site', cache = false })` → `{ base, site }`

Copies the fixture into a fresh temp mirror of the repo: `base` holds symlinks to the repo's `views/`, `assets/`, `config/`, `package.json` and `node_modules/` (those that exist), and `site` the copied fixture at the same relative path, so plugin lookups resolve as in the repo and the fixture's own `public/` is never touched. A fixture that names the theme by path (`theme: ../..`) gets it as an installed package in the copy: `node_modules/<package name>` links to the repo and `theme:` holds that name, because `nera validate` refuses a theme folder outside the site (`path-outside-root`). That needs a scoped package name; any other `theme:` stays as written. Not copied: `public/`, `node_modules/`, plugin-search's `theme/assets/search-index*.json` and, unless `cache` is `true`, the image cache `.nera-cache/`. `mutate(site)` then changes the copy; it must be synchronous (a returned promise throws), and a `mutate` that throws removes the mirror. Removed after the test file; from a `globalSetup`, remove `base` yourself.

#### `appendYaml(site, file, text)`

Appends raw YAML lines to `<site>/config/<file>` (later keys win). A missing file throws.

#### `buildVariants({ root, variants, warmCache = false, fixture = 'test/site' })` → `Promise<Record<string, Build>>`

Builds each variant in its own mirror. `variants` is `{ name: mutate | null }` (`null`: the fixture as committed). Each `Build` is `{ name, base, site, public, build, validate, check }`, where `build`, `validate` and `check` are the `nera()` results of `nera build`, `nera validate --json` and `nera check --json`. A failing build is a result, not an error; when a variant cannot be made at all, every mirror made so far is removed and the error is thrown.

Without `warmCache` all variants build in parallel, without the fixture's `.nera-cache/`. With `warmCache: true` (themes whose image cache takes minutes to fill cold) every mirror gets a copy of the fixture's cache, the first variant builds alone, its cache is copied back into the fixture (keep `.nera-cache/` git-ignored and cache it in CI), and the others then build from it in parallel.

#### `themeGlobalSetup({ key = 'builds', ...buildVariantsOptions })` → `{ setup, teardown }`

A vitest `globalSetup` that runs `buildVariants` once before any test file and hands the result to the tests as `inject(key)`; `teardown` removes every mirror.

```js
// test/global-setup.js
import path from 'node:path'
import { appendYaml, themeGlobalSetup } from '@nera-static/test-utils/theme'

export const { setup, teardown } = themeGlobalSetup({
    root: path.resolve(import.meta.dirname, '..'),
    variants: {
        default: null,
        sub: (site) => appendYaml(site, 'app.yaml', 'base_path: /sub'),
    },
})
```

```js
// vitest.config.js
export default neraConfig({
    // the variants are built once, before the test files
    globalSetup: ['test/global-setup.js'],
})
```

### Variant edits

For the `mutate(site)` of a variant. Each throws when its anchor is gone, so a variant cannot silently build the fixture unchanged after the fixture moved on.

#### `editFile(file, change)`

Rewrites `file` with `change(text)`, the new text made from the old one.

#### `replaceOnce(text, pattern, replacement)` → `string`

`text.replace(pattern, replacement)` that throws unless the RegExp `pattern` matches exactly once (counted as if it had the `g` flag).

#### `afterSlug(site, page, lines)`

Adds the frontmatter `lines` (an array of strings) right after the `slug:` line of `<site>/pages/<page>`; a page without one throws.

#### `withoutBusiness(site, keys)`

Removes the `keys` of `business` from `<site>/config/app.yaml` and writes the file back as JSON (which is YAML; comments are lost). A file without a `business` map throws.

```js
nohours: (site) => withoutBusiness(site, ['hours', 'hours_note']),
facts: (site) => afterSlug(site, 'about.md', ['facts: []']),
reordered: (site) => editFile(path.join(site, 'pages', 'stacks', 'one.md'), (text) =>
    replaceOnce(text, /^stack_order: \d+$/m, 'stack_order: 2')),
```

### The theme suites

Each suite registers one `describe` with one test per case, and every failure names the file, selector or value and what to change. The build suites take the `public` directories of a `buildVariants` result; the source suites take the repo `root` and the theme's own lists. Nothing about a particular theme is a default except file locations. A missing file or an empty build is a failing case, not a crash; bad options throw when the suite is registered.

```js
// test/override.test.js
import { inject } from 'vitest'
import { overrideSuite } from '@nera-static/test-utils/theme'

const builds = inject('builds')

overrideSuite({
    overridden: builds.default.public,
    fallback: builds.noplugins.public,
    marker: '<!-- fixture: footer-extra override-->',
    minPages: 34,
})
```

#### `overrideSuite(options)`: `describe('Per-file override')`

| Option | Default | Meaning |
|---|---|---|
| `overridden` | (required) | `public/` of the build whose fixture overrides the footer partial |
| `fallback` | | `public/` of a build without the override |
| `marker` | (required) | the exact text the fixture's override prints |
| `footerClass` | `'site-footer'` | the footer's class |
| `before` | `[]` | classes inside the footer that render before the override |
| `after` | `['site-footer__legal', 'site-footer__copy']` | classes inside the footer that render after it |
| `minPages` | `1` | the fewest pages the overridden build renders |

Cases: renders the override inside `footer.<footerClass>` on every page (once, after each `before` class, before each `after` class, on at least `minPages` pages); with `fallback`, falls back to the theme's own partial (no marker, every `after` class present).

#### `subdirectorySuite(options)`: `describe('Subdirectory deploy')`

| Option | Default | Meaning |
|---|---|---|
| `publicDir` | (required) | `public/` of the build with `base_path` |
| `basePath` | (required) | that `base_path`, e.g. `'/sub'` |
| `minUrls` | `1` | the fewest local `href`/`src` values over all pages |
| `stylesheet` | `'css/theme.css'` | the theme's stylesheet, relative to `public/` |
| `brandClass` | `'site-header__brand'` | the class of the header's home link |
| `groups` | `[]` | `{ tag, className, links?, optional? }`: elements whose links must all start with the base path; `links` their exact number, `optional` when not every page has the element |
| `fonts` | | `{ dir, count? }`: where the theme's fonts land below `public/`, and how many the stylesheet names |

Cases: prefixes every local `href` and `src` (`http(s):`, `//`, `data:`, `mailto:`, `tel:` and `#` excepted, at least `minUrls` of them) and every `srcset` candidate with the base path; links the stylesheet first, the brand link and each group's links under the base path; with `fonts`, every font the built stylesheet names exists below `public/<dir>/`.

#### `tokensSuite(options)`: `describe('Tokens')`

| Option | Default | Meaning |
|---|---|---|
| `root` | (required) | absolute root of the theme repo |
| `defaults` | (required) | `public/` of the fixture as committed |
| `overrides` | (required) | `public/` of the variant that overrides a token |
| `prefix` | (required) | the custom-property prefix, e.g. `'--theme'` (`<prefix>-<group>-<name>`, `_` becomes `-`) |
| `override` | (required) | `{ token: 'group.name', value }` the variant sets |
| `injected` | | a site token `{ token, value }` whose value holds `}` and must not be emitted |
| `config` | `'config/theme.yaml'` | the theme's config, relative to `root` |
| `css` | `'assets/css/theme.css'` | the stylesheet, relative to `root`; `null` skips its two cases |
| `ignoreLocals` | `['--nera-']` | local property prefixes the "applies" case skips |

Cases: reads its defaults from the config; emits every default in one `:root` rule on every page; emits the site's override and keeps every other token at its default; with `injected`, does not emit a value containing `}`; unless `css: null`, the stylesheet reads every token as `var(<prop>, <the same default>)` and no unknown one, and applies every local property that reads a token.

#### `contractSuite(options)`: `describe('Contract present')`

Read from `views/`, the config (through core's YAML parser) and the stylesheet. View paths are relative to `views/`.

| Option | Default | Meaning |
|---|---|---|
| `root` | (required) | absolute root of the theme repo |
| `views` | (required) | views and partials that must exist |
| `seams` | (required) | seams that must exist, with `//-` comments only |
| `filledSeams` | `[]` | seams of `seams` whose default markup is part of the contract (they only have to exist) |
| `withdrawnSeams` | `[]` | seams that must not exist |
| `pageTypes` | (required) | page types, e.g. `'pages/home.pug'` |
| `blocks` | (required) | blocks the layout defines, e.g. `['head', 'header', 'main', 'footer', 'scripts']` |
| `helpers` | (required) | functions the helpers file defines |
| `globals` | `[]` | other top-level names `views/` may declare |
| `keys` | (required) | the config's top-level keys |
| `tokens` | (required) | `{ group: [names] }`, exactly the token names per group |
| `values` | `{}` | defaults by dotted key (`'tokens.color'`), each deep-equal to its value or matching its RegExp |
| `tKeys` | (required) | UI string keys that go through `t()` |
| `classes` | (required) | public classes written in `views/` |
| `computedClasses` | `{}` | classes of `classes` built at render time → the source string(s) or RegExp(s) in `views/` that build them |
| `absentClasses` | `[]` | classes neither rendered in `views/` (comment lines aside) nor styled |
| `pluginData` | `[]` | plugin data names no view reads as `meta.`, `app.`, `item.meta.` or `page.meta.<name>` |
| `contentOutputOnly` | `false` | `content` may only be output or tested, never parsed |
| `layout` | `'layouts/layout.pug'` | the layout |
| `helpersFile` | `'partials/helpers.pug'` | the helpers |
| `config` | `'config/theme.yaml'` | the config, relative to `root` |
| `css` | `'assets/css/theme.css'` | the stylesheet, relative to `root` |

Cases: ships every view and partial; ships every seam empty (and no withdrawn seam); ships every page type, each extending the layout and filling `block main`; the layout defines every block; the helpers file defines the helpers and `views/` no other top-level name than them and `globals`; ships no `views/vendor/`; the config declares every key and exactly the listed tokens (non-empty scalars without `<>{};`); with `values`, keeps those defaults; uses every public class in `views/`; with `absentClasses`, uses none of them; with `pluginData`, reads no plugin data; with `contentOutputOnly`, outputs `content` without parsing it; passes every UI string through `t()`.

#### `couplingSuite(options)`: `describe('No unlisted plugin coupling')`

Read from the stylesheet, comments and at-rule preludes aside.

| Option | Default | Meaning |
|---|---|---|
| `root` | (required) | absolute root of the theme repo |
| `classes` | (required) | the theme's public classes |
| `plugins` | `[]` | the plugin classes the theme styles: the `pluginClassesSuite` map, or a flat list |
| `minClasses` | `1` | the fewest classes the stylesheet selects |
| `scopes` | `{}` | plugin BEM block → the theme class it is styled under, e.g. `{ nav: '.site-header__nav' }` |
| `unstyled` | `[]` | plugin elements that must stay unstyled, e.g. `['contact-form__decoy']` |
| `css` | `'assets/css/theme.css'` | the stylesheet, relative to `root` |

Cases: uses only public classes and listed plugin classes (at least `minClasses`); with `scopes`, styles each block only under its theme class; with `unstyled`, never styles those elements, and no rule below their block has a classless subject.

#### `pluginClassesSuite(options)`: `describe('Plugin classes exist')`

Read from the plugin packages in `<root>/node_modules`.

| Option | Default | Meaning |
|---|---|---|
| `root` | (required) | absolute root of the theme repo |
| `plugins` | (required) | `{ '<package>': { range: '^x.y.z', classes } }`: the caret peer floor and the classes the theme styles |
| `computed` | `{}` | `{ <class>: RegExp }` for listed classes a plugin builds at render time, matched by the source that builds them |

Two cases per plugin: installed at the major.minor of its floor, with a patch at or above the floor's; every listed class is in the package's `.pug`, `.js` or `.css` files as a whole name.

## 📷 Sample photographs (`@nera-static/test-utils/photos`)

For the starters and themes that ship photographs: downscaled copies of the originals, small enough for the package and still wide enough for `@nera-static/plugin-images`. It needs [`sharp`](https://sharp.pixelplumbing.com/), an optional peer dependency (`npm install --save-dev sharp`); without it, the first call throws with that command. No other entry point loads sharp.

```js
// scripts/downscale-photos.js
import path from 'node:path'
import { downscalePhotos } from '@nera-static/test-utils/photos'

const written = await downscalePhotos({
    source: path.resolve(import.meta.dirname, '../../nera-theme-tresen/test/site/theme/assets/images'),
    target: path.resolve(import.meta.dirname, '../theme/assets/images'),
})
```

#### `downscalePhotos({ source, target, longEdge = 2400, quality = 82 })` → `Promise<{ file, width, height, size }[]>`

Writes a copy of every JPEG (`.jpg`, `.jpeg`, any case) in the folder `source` into the folder `target` under the same name: turned upright by its EXIF orientation, fitted inside `longEdge` × `longEdge` pixels (never enlarged), saved with mozjpeg at `quality`, and **without EXIF, GPS or ICC metadata**. Both paths are absolute; `target` is created when missing.

-   The JPEGs in `target` that have no original are removed; every other file there (a `CREDITS.md`, an SVG) is kept.
-   Deterministic: the same originals give the same bytes, so re-running it leaves git clean.
-   Returns one entry per copy, sorted by file name, with its pixel size and its `size` in bytes, for the script to print.
-   A missing `source` folder throws; a wrong option throws a `TypeError` that names it.

## 📝 A starter's `config/cms.yaml` (`@nera-static/test-utils/cms`)

For a starter that ships a `config/cms.yaml`, the editing schema Nera Pro reads (labels, help texts, field types, default values and a target folder per page type). Nera itself ignores the file.

### `cmsSuite(options)`: `describe('config/cms.yaml')`

```js
// test/cms.test.js
import path from 'node:path'
import { cmsSuite } from '@nera-static/test-utils/cms'

const ROOT = path.resolve(import.meta.dirname, '..')

cmsSuite({
    file: path.join(ROOT, 'config/cms.yaml'),
    pages: path.join(ROOT, 'pages'),
    views: [
        path.join(ROOT, 'theme/views'),
        path.join(ROOT, 'node_modules/@nera-static/theme-blog/views'),
    ],
    folders: { 'pages/post.pug': 'posts' },
})
```

| Option | Default | Meaning |
|---|---|---|
| `file` | (required) | absolute path of the `cms.yaml` |
| `pages` | (required) | absolute path of the `pages/` folder, or `{ 'pages/index.md': '/absolute/source.md' }` when a variant's pages come from several folders |
| `views` | (required) | the absolute, existing `views/` folders a layout may come from |
| `folders` | `{}` | exactly the page types that have a `folder`, with that folder relative to `pages/` |
| `listLayout` | none | a layout of which each of those folders must hold a page too, e.g. `'pages/list.pug'` |
| `stringFields` | `[]` | fields that must be `type: string`, because Nera Pro could take a comma in their text for a list |
| `untypedMappings` | `[]` | fields whose value is a mapping: they must have no `type`, since the format has none for it |
| `markers` | `{}` | frontmatter that needs no field when it has exactly this value, e.g. `{ type: 'stack' }`; `layout` never needs one |
| `title` | `'config/cms.yaml'` | the `describe` title, for a starter with one file per variant |

`stringFields` and `untypedMappings` name a field as `'image'` for every page type, or as `'<page type>.<field>'` (`'folder:pages/stacks.title'`) for one. A name no page type declares fails.

A page's type is its `layout`, or `folder:` plus its folder (`folder:pages/stacks`) when it has none. The cases:

1.  the first line is `# Read by Nera Pro only; Nera ignores this file.`, and the file holds `version: 1`, then `page_types`, nothing else;
2.  it declares exactly the page types of the sample pages;
3.  every layout it declares is a file in one of `views`;
4.  `folder` stands exactly where `folders` says, and a page of that type (and of `listLayout`) sits directly in the folder;
5.  every page type and field has a `label`, a `help` is a text, every key and type is one the format knows, every page type has fields, and none is named `layout` or `lang` (Nera Pro drops those);
6.  every `list_of_objects` field has labelled `entries`, no other field has any;
7.  a `default` fits its field's type by the rules of the last case, and a `date` is a day that exists; a `list_of_objects` and a field of `untypedMappings` have none;
8.  the fields of `stringFields` and `untypedMappings` have the type, or no type, they need (only when one of the two is given);
9.  every key a sample page writes is a field of its page type, and its value fits: text without a type, an unquoted `YYYY-MM-DD` for `date`, a whole number for `number`, only texts in a `list`, only mappings with declared keys in a `list_of_objects`.

### `expectSameBuildWithout(site, file, options = {})` → `Promise<string[]>`

Asserts that Nera ignores a file of the site: `nera build` publishes the same files, byte for byte, with and without `file` (relative to the absolute `site`), and no file of its name. A failure lists the published files that differ. `file` is put back afterwards, also when the check fails; `public/` stays as the last build left it. The file is gone from `site` while the second build runs, so pass a scaffolded site, not the starter's repo, and give the test a timeout that fits two builds. Returns the published files, sorted, to check that the build held what you expect. `options` (`{ root }`) goes to `nera()`.

```js
const files = await expectSameBuildWithout(site, 'config/cms.yaml')
expect(files).toContain('index.html')
```

## Moving a repo onto test-utils

| Before | After |
|---|---|
| `vitest.config.js` with its own `test` block | `export default neraConfig({ /* only the extras */ })` |
| sitemap-style `test/helpers.js`: `tempDir`, `write`, `build` | `tempDir`, `writeFiles(root, files)`, `makeSite` + `buildSite(root)` |
| structured-data's `site(files)` | `makeSite({ files, plugins: { name: entry } })` + `buildSite` |
| `process.chdir` + writing `config/<name>.yaml` in a hook test | `useSiteCwd({ 'config/<name>.yaml': … })` |
| a spy on `console.warn` | `captureConsole('warn')`, or the `warnings` of `buildSite` |
| the themes' `test/helpers/html.js` | the HTML readers from `@nera-static/test-utils` (same behaviour) |
| the themes' `makeSite(name, mutate)`, `appendYaml`, `buildVariant` | `mirrorFixture`, `appendYaml`, `buildVariants` from `./theme` |
| the business themes' `withoutBusiness`, `editFile`, `replaceOnce`, `afterSlug` in `test/variants.js` | the same names from `./theme` (`replaceOnce` also throws on several matches) |
| the themes' `test/global-setup.js` | `export const { setup, teardown } = themeGlobalSetup({ root, variants })`; the variants stay yours |
| the themes' and starters' `parseYaml`, `loadYaml`, `frontmatter` | the same names from `@nera-static/test-utils` (core's parser and options) |
| a starter's `nera(args, cwd)` with `execFileSync` | `await nera(cwd, args, { root })` |
| a starter's scaffold and "builds clean" tests | `scaffoldStarter`, `STRICT_VALIDATE`, `await expectCleanBuild(site)` |
| `test/publish-template.test.js` | `publishTemplateSuite({ root, pluginName, templates, assets? })` |
| the themes' contract, override, coupling, plugin-class, subdirectory and token tests | the six suites; the theme's lists (`test/helpers/contract.js`) stay in the repo |
| a contrast helper | `contrast(a, b)`, `luminance(hex)` |
| a starter's `test/cms.test.js` | `cmsSuite({ file, pages, views, folders })` from `./cms`; the tests of its own sample content stay |
| a starter's build with and without `config/cms.yaml` | `await expectSameBuildWithout(site, 'config/cms.yaml')` from `./cms` |
| a starter's `scripts/downscale-photos.js` with its own sharp pipeline | `downscalePhotos({ source, target })` from `./photos`; the folders stay yours |

Where test-utils is stricter than the copies, a red test after the move is a real finding, not a reason to change the options:

-   `expectCleanBuild` checks the exit codes and stderr as well; the `execFileSync` copies read stdout only, so a plugin's `console.warn` never failed them.
-   `publishTemplateSuite` runs the refuse case with `--force` and covers `--force` for every plugin; `overrideSuite` with `fallback` requires every `after` class, not just one.
-   `tokensSuite` checks every page and the stylesheet for every theme; `contractSuite` checks every token value; `pluginClassesSuite` catches an installed patch below the floor.
-   `cmsSuite` takes the strictest check of the starters' copies: a date must be unquoted and without a time, a `number` whole, a `list` all texts, an entry key a page writes must be declared, and the version is written `1`, not `1.0`, which Nera Pro warns about.

It is looser in four places:

-   `overrideSuite`'s `minPages` and `couplingSuite`'s `minClasses` are floors, where some copies compared an exact count.
-   `pluginClassesSuite` accepts an installed patch above the floor, where a copy required the floor exactly.
-   `listFiles` takes its extensions optionally and returns `/` paths on every platform.
-   `cmsSuite` accepts a page without a layout when its folder is a declared page type, where the blog starters' copies required a layout on every page; and it does not ask that a page type sits in its `folder` only, as the portfolio starter's copy did.

## 🧪 Development

```bash
npx vitest run
npm run lint
```

`npm test` runs the suite once, `npm run test:watch` in watch mode. The package tests itself with its own preset and helpers: every helper has a test in `test/<module>.test.js`, and every suite runs against a passing and a failing temp fixture for each case it generates.

## 📦 License

MIT
