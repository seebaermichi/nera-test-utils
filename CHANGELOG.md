# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.7.0] - 2027-01-01

### Added

-   `STRICT_VALIDATE` turns on the four link rules of `@nera-static/validate` 1.17.0: `link-broken`, `link-anchor`, `link-image` and `link-language`. A site with a finding of these rules already failed `expectCleanBuild` with that validator, as a warning.

### Changed

-   `mirrorFixture`, `buildVariants` and `themeGlobalSetup` install the theme as a package in the copied fixture when its `theme:` is the repo by path (`../..`): `node_modules/<package name>` links to the repo and `theme:` holds that name. `nera validate` refuses a theme folder outside the site since `@nera-static/validate` 1.13.0 (`path-outside-root`), so every theme's "validates clean" test failed with a current CLI. The fixture itself is not changed. `app.theme.package` is the theme's name in these builds, no longer `null`.

## [1.6.0] - 2027-01-01

### Changed

-   `$` and `jsonLd` run on `parse5` and `css-select` instead of `cheerio`, whose current release depends on a vulnerable `domutils`. `$` keeps the names and results of cheerio for everything the tests of the Nera repos use; the README lists it. What is not on that list (changing the page beyond `text(value)` and `removeAttr`, `cheerio`'s own selectors such as `:first`) no longer exists.

## [1.5.0] - 2026-12-28

### Added

-   `cmsSuite` knows the field key `default`, the value a new page starts with in Nera Pro (`@nera-static/validate` 1.18.0), which it reported as unknown. A new case checks it: the value fits the field's type by the rules a sample page's value has to meet, a `date` is a day that exists, and a `list_of_objects` and a field of `untypedMappings` have none.

## [1.4.1] - 2026-12-24

### Changed

-   `cmsSuite` reads texts with `isText` of `@nera-static/plugin-utils/values` instead of a copy of its own. Nothing changes for a test that uses it.

## [1.4.0] - 2026-12-24

### Added

-   `@nera-static/test-utils/cms` for a starter that ships a `config/cms.yaml`, the editing schema for Nera Pro. `cmsSuite({ file, pages, views, folders, listLayout, stringFields, untypedMappings, markers, title })` registers the checks the starters wrote in their own `test/cms.test.js`: format version 1, the page types against the sample pages and the views, labels, types and entries, and a field of a fitting type for every key a sample page writes. Where the starters' copies read a value differently, the strictest reading counts.
-   `expectSameBuildWithout(site, file, { root })`, from the same entry point: `nera build` publishes the same files, byte for byte, with and without the file, and no copy of it. Returns the published files; the file is put back, also when the check fails.

## [1.3.0] - 2026-12-08

### Added

-   `@nera-static/test-utils/photos` exports `downscalePhotos({ source, target, longEdge = 2400, quality = 82 })`, the sample-photo step the starters wrote in their own `scripts/downscale-photos.js`: every JPEG of `source` upright, fitted inside the long edge, mozjpeg, without EXIF, GPS or ICC metadata, into `target`; stale JPEGs there are removed, every other file is kept.
-   `sharp` `^0.35.0` as an optional peer dependency, loaded only by `./photos` on its first call; without it, `downscalePhotos` throws with the install command.

## [1.2.0] - 2026-12-07

### Added

-   `@nera-static/test-utils/theme` exports the edits of a variant the business themes defined in their own `test/variants.js`: `editFile(file, change)`, `replaceOnce(text, pattern, replacement)` (throws unless the pattern matches exactly once), `afterSlug(site, page, lines)` (frontmatter after a page's `slug:` line) and `withoutBusiness(site, keys)` (keys of `business` removed from `config/app.yaml`).

## [1.1.1] - 2026-12-03

### Changed

-   The `publishTemplateSuite({ assets })` example in the README and in the option's error message names a neutral `probe.js`: `@nera-static/plugin-search` 3.0.0 no longer publishes `views/search.js`, it ships its script with every build.

## [1.1.0] - 2026-11-28

### Added

-   `nera(cwd, args, { root })` runs the CLI repo's own bin when `root` is the `@nera-static/nera` repo itself (its `package.json` names that package), before looking in `node_modules`, so the CLI's tests need no symlinked root to run the code under test. Any other `root` resolves as before.

## [1.0.2] - 2026-11-28

### Fixed

-   `writeFiles` writes a path whose name starts with two dots (`..cache/a.js`, `b/..c`): it refused it as "outside the root" because it checked the relative path's first two characters instead of its first segment. A `..` segment that leaves the root is still refused. The check is plugin-utils' `isInside`.

## [1.0.1] - 2026-11-27

### Changed

-   The path check every suite's options share (a path below the repo root: not empty, not absolute, no `..` segment) is defined once, in `src/files.js`, instead of twice. No option is accepted or refused differently; it is not exported.

## [1.0.0] - 2026-11-27

### Added

-   First release: the shared test helpers, test suites and canonical vitest config of the Nera repos, as a devDependency. Three entry points: `@nera-static/test-utils` (helpers and `publishTemplateSuite`), `@nera-static/test-utils/theme` (fixture builds and the theme suites) and `@nera-static/test-utils/vitest` (the preset). ESM, Node.js 22.12.0 or later.
-   Peer dependencies: `vitest` `^5.0.0`; `@nera-static/core` `^4.15.0` and `@nera-static/nera` `^1.11.0`, both optional and only resolved by the helpers that need them, with an install hint when they are missing. Two runtime dependencies: `cheerio`, for `$` and `jsonLd`, and `@nera-static/plugin-utils` `^1.8.0`, for `isPlainObject` and `escapeRegExp` in the option checks and `FRONTMATTER_OPTIONS` and `splitFrontmatter` in `frontmatter`.
-   `neraConfig(test)` and `CANONICAL_TEST`: the canonical vitest `test` block (`include: ['test/**/*.test.js']`, `environment: 'node'`, `restoreMocks`, `unstubEnvs`, `unstubGlobals`), the caller's keys merged over it.
-   File helpers: `tempDir(prefix)` (realpath'd, removed after the test file), `writeFiles(root, files)` (`null` removes, paths outside `root` refused), `listFiles(dir, extensions?)`, `captureConsole(method)`.
-   YAML helpers on core's own `yaml` package: `parseYaml(text)`, `loadYaml(file)` and `frontmatter(file)`, which finds and parses a page's frontmatter with core's options and fence rule from `@nera-static/plugin-utils/frontmatter`.
-   Site helpers: `makeSite({ files, plugins })` (a temp site with a `package.json`, `config/app.yaml` and layout, plugins under test as local plugins), `folders(root)`, `buildSite(root)` (core's `run()` from inside the site → `{ warnings, logs }`), `useSiteCwd(files)` for hook unit tests, `readPublic(root, rel)`.
-   HTML readers: `pages`, `page`, `countTags`, `tags`, `attr`, `elementByClass`, `stripTags`, `$` (cheerio) and `jsonLd`; WCAG 2.2 `luminance(hex)` and `contrast(a, b)`.
-   CLI helpers: `nera(cwd, args, { root })` → `{ code, stdout, stderr }` with the installed CLI, `scaffoldStarter(repoRoot, name, args)`, `expectCleanBuild(site)` (build, check and validate clean, text and JSON, stdout and stderr) and `STRICT_VALIDATE`.
-   `publishTemplateSuite({ root, pluginName, templates, assets, bin })`: five cases for a plugin's `publish-template` bin (publishes every template, skips existing ones, overwrites with `--force`, refuses outside a Nera project, publishes into `theme/` on a themed site), plus three per asset.
-   Theme fixture builds: `mirrorFixture`, `appendYaml`, `buildVariants` (in parallel, or from a warmed image cache) and `themeGlobalSetup` → `{ setup, teardown }`.
-   Theme suites driven by a per-theme options object: `contractSuite`, `overrideSuite`, `couplingSuite`, `pluginClassesSuite`, `subdirectorySuite` and `tokensSuite`. Every failing case names the file, the offending value and what to change.
