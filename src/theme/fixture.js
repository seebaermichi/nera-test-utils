// Temporary mirrors of a theme repo's fixture site, the variant builds made
// from them and the `globalSetup` that builds them once per run, as the
// themes' `test/helpers/site.js` and `test/global-setup.js` do.
//
// A mirror is a fresh temp dir holding symlinks to the repo's `views/`,
// `assets/`, `config/`, `package.json` and `node_modules/` and a copy of the
// fixture at the same relative path (`test/site` by default), so its plugin
// lookups resolve exactly as in the repo, and the fixture's own `public/` is
// never touched. The fixture names the theme by path (`theme: ../..`), which
// `nera validate` refuses as a folder outside the site, so the copy uses the
// theme as a real site does: as an installed package.
import fs from 'node:fs'
import path from 'node:path'
import { isPlainObject } from '@nera-static/plugin-utils/values'
import { tempDir } from '../files.js'
import { nera } from '../cli.js'

const LINKED = Object.freeze(['views', 'assets', 'config', 'package.json', 'node_modules'])
const NOT_COPIED = new Set(['public', 'node_modules', '.nera-cache'])
// plugin-search's indexes, which a direct `nera build` of the fixture leaves
// in its assets: every mirror's build writes its own, or none.
const SEARCH_INDEX = /^theme\/assets\/search-index[^/]*\.json$/
const CACHE = '.nera-cache'

function checkRoot(helper, root) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || !fs.existsSync(root)) {
        throw new TypeError(
            `${helper} expects root as the absolute path of the theme repo, got ${JSON.stringify(root)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'..\').',
        )
    }
}

function fixtureDir(helper, root, fixture) {
    const dir = typeof fixture === 'string' ? path.resolve(root, fixture) : root
    const inside = path.relative(root, dir)
    if (inside === '' || inside.startsWith('..') || path.isAbsolute(inside)) {
        throw new TypeError(
            `${helper} expects fixture as a path inside the repo, e.g. 'test/site', got ${JSON.stringify(fixture)}.`,
        )
    }
    if (!fs.existsSync(dir)) throw new Error(`${helper}: the fixture ${dir} does not exist.`)
    return dir
}

// The `theme:` line of config/app.yaml, quoted or not, with its comment kept.
const THEME_LINE = /^(theme:[ \t]*)(['"]?)(\.[^'"#\s]*)\2(?=[ \t]*(?:#.*)?$)/m

// Where the copied site's `theme:` is the repo itself by path, link the repo
// into the site's node_modules and name the package instead. Only a scoped
// name can be used verbatim in `theme:`; any other fixture stays as it is.
function installTheme(root, source, site) {
    const appFile = path.join(site, 'config', 'app.yaml')
    const manifest = path.join(root, 'package.json')
    if (!fs.existsSync(appFile) || !fs.existsSync(manifest)) return
    const text = fs.readFileSync(appFile, 'utf-8')
    const spec = THEME_LINE.exec(text)?.[3]
    if (spec === undefined || path.resolve(source, spec) !== path.resolve(root)) return
    const { name } = JSON.parse(fs.readFileSync(manifest, 'utf-8'))
    if (typeof name !== 'string' || !/^@[\w.-]+\/[\w.-]+$/.test(name)) return

    const link = path.join(site, 'node_modules', name)
    fs.mkdirSync(path.dirname(link), { recursive: true })
    fs.symlinkSync(root, link, 'dir')
    fs.writeFileSync(appFile, text.replace(THEME_LINE, (line, key) => `${key}'${name}'`))
}

/**
 * Copy the theme's fixture site into a fresh temp mirror of the repo, then
 * let `mutate(site)` change the copy.
 *
 * A fixture whose `theme:` is the repo by path (`../..`) gets the theme as an
 * installed package in the copy, before `mutate`: `node_modules/<name>` links
 * to the repo and `theme:` holds the repo's package name, so `nera validate`
 * sees no folder outside the site.
 *
 * Not copied: the fixture's `public/` and `node_modules/`, plugin-search's
 * `theme/assets/search-index*.json` and, unless `cache` is set, the
 * plugin-images cache `.nera-cache/`. A repo entry that does not exist is
 * not linked. Inside a test file the mirror is removed after the file; from a
 * `globalSetup`, remove `base` in its teardown (`themeGlobalSetup` does).
 *
 * @param {{ root: string, name: string, mutate?: (site: string) => void, fixture?: string, cache?: boolean }} options
 *   `root`: absolute repo root; `name`: names the temp dir; `mutate`: a synchronous change of the copy;
 *   `fixture`: the fixture's path in the repo (`'test/site'`); `cache`: copy `.nera-cache/` too
 * @returns {{ base: string, site: string }} the mirror's root and the copied fixture in it
 */
export function mirrorFixture({ root, name, mutate, fixture = 'test/site', cache = false } = {}) {
    checkRoot('mirrorFixture({ root })', root)
    if (typeof name !== 'string' || !/^[\w.-]+$/.test(name)) {
        throw new TypeError(
            `mirrorFixture({ name }) expects a plain name such as 'default' or 'sub', got ${JSON.stringify(name)}.`,
        )
    }
    if (mutate !== undefined && mutate !== null && typeof mutate !== 'function') {
        throw new TypeError(
            'mirrorFixture({ mutate }) expects a function (site) => void, or null for the fixture as committed, ' +
                `got ${typeof mutate}.`,
        )
    }
    const source = fixtureDir('mirrorFixture({ fixture })', root, fixture)

    const base = tempDir(`nera-mirror-${name}-`)
    for (const entry of LINKED) {
        if (fs.existsSync(path.join(root, entry))) fs.symlinkSync(path.join(root, entry), path.join(base, entry))
    }
    const site = path.join(base, path.relative(root, source))
    fs.cpSync(source, site, {
        recursive: true,
        filter: (src) => {
            const rel = path.relative(source, src).split(path.sep)
            if (rel[0] === CACHE) return cache
            return !NOT_COPIED.has(rel[0]) && !SEARCH_INDEX.test(rel.join('/'))
        },
    })
    installTheme(root, source, site)
    if (mutate) {
        // A mutate that fails leaves no mirror behind, also in a globalSetup.
        try {
            const result = mutate(site)
            if (typeof result?.then === 'function') {
                throw new TypeError(
                    `mirrorFixture({ mutate }) of "${name}" returned a promise. ` +
                        'Make it synchronous (fs.*Sync): the copy is built right after it returns.',
                )
            }
        } catch (err) {
            fs.rmSync(base, { recursive: true, force: true })
            throw err
        }
    }
    return { base, site }
}

/**
 * Append raw YAML to one of a copied site's config files (later keys win).
 *
 * @param {string} site the copied site (from `mirrorFixture`)
 * @param {string} file the file below `config/`, e.g. `'app.yaml'`
 * @param {string} text YAML lines, e.g. `'base_path: /sub'`
 */
export function appendYaml(site, file, text) {
    const target = path.join(site, 'config', file)
    if (!fs.existsSync(target)) {
        throw new Error(`appendYaml: ${target} does not exist. Write the whole file with fs.writeFileSync instead.`)
    }
    fs.appendFileSync(target, `\n${text}\n`)
}

const removeAll = (results) => {
    for (const { base } of results) fs.rmSync(base, { recursive: true, force: true })
}

async function buildVariant({ root, fixture, cache }, name, mutate) {
    const { base, site } = mirrorFixture({ root, name, mutate, fixture, cache })
    try {
        const build = await nera(site, ['build'], { root })
        const validate = await nera(site, ['validate', '--json'], { root })
        const check = await nera(site, ['check', '--json'], { root })
        return { name, base, site, public: path.join(site, 'public'), build, validate, check }
    } catch (err) {
        fs.rmSync(base, { recursive: true, force: true })
        throw err
    }
}

/**
 * Build each variant of the fixture in its own mirror: `nera build`, then
 * `nera validate --json` and `nera check --json` on the result. Every result
 * keeps each command's `{ code, stdout, stderr }`; a failing build is a
 * result, not an error.
 *
 * Without `warmCache` all variants build in parallel, without the fixture's
 * `.nera-cache/`. With it (themes whose plugin-images cache takes minutes to
 * fill cold) every mirror gets a copy of the fixture's `.nera-cache/`; the
 * first variant builds alone, its cache is copied back into the fixture (keep
 * it git-ignored, cache it in CI), and the other variants then build from
 * that warm cache, in parallel.
 *
 * When a build cannot run at all, every mirror made so far is removed
 * before the error is thrown.
 *
 * @param {{ root: string, variants: Record<string, ((site: string) => void) | null>, warmCache?: boolean, fixture?: string }} options
 *   `variants`: name -> synchronous change of the copy, `null` for the fixture as committed
 * @returns {Promise<Record<string, { name: string, base: string, site: string, public: string, build: object, validate: object, check: object }>>}
 */
export async function buildVariants({ root, variants, warmCache = false, fixture = 'test/site' } = {}) {
    checkRoot('buildVariants({ root })', root)
    if (!isPlainObject(variants) || Object.keys(variants).length === 0) {
        throw new TypeError('buildVariants({ variants }) expects an object of { name: mutate | null } with at least one entry, e.g. { default: null, sub: (site) => appendYaml(site, \'app.yaml\', \'base_path: /sub\') }.')
    }
    const source = fixtureDir('buildVariants({ fixture })', root, fixture)
    const entries = Object.entries(variants)
    const done = []

    const settle = async (batch, cache) => {
        const settled = await Promise.allSettled(
            batch.map(([name, mutate]) => buildVariant({ root, fixture, cache }, name, mutate)),
        )
        done.push(...settled.filter((s) => s.status === 'fulfilled').map((s) => s.value))
        const failed = settled.find((s) => s.status === 'rejected')
        if (failed) {
            removeAll(done)
            throw failed.reason
        }
    }

    if (warmCache) {
        await settle(entries.slice(0, 1), true)
        const warm = path.join(done[0].site, CACHE)
        if (fs.existsSync(warm)) {
            fs.rmSync(path.join(source, CACHE), { recursive: true, force: true })
            fs.cpSync(warm, path.join(source, CACHE), { recursive: true })
        }
        await settle(entries.slice(1), true)
    } else {
        await settle(entries, false)
    }
    return Object.fromEntries(done.map((result) => [result.name, result]))
}

/**
 * A vitest `globalSetup` that builds the variants once per run, before any
 * test file, and hands them to the tests as `inject(key)`; its teardown
 * removes every mirror. In `test/global-setup.js`:
 * `export const { setup, teardown } = themeGlobalSetup({ root, variants })`.
 *
 * @param {{ root: string, variants: Record<string, ((site: string) => void) | null>, warmCache?: boolean, fixture?: string, key?: string }} options
 *   as `buildVariants`, plus `key`: the name the tests inject (`'builds'`)
 * @returns {{ setup: (project: { provide: (key: string, value: unknown) => void }) => Promise<void>, teardown: () => void }}
 */
export function themeGlobalSetup({ key = 'builds', ...options } = {}) {
    if (typeof key !== 'string' || key === '') {
        throw new TypeError(
            `themeGlobalSetup({ key }) expects the name the tests inject, e.g. 'builds', got ${JSON.stringify(key)}.`,
        )
    }
    let builds = {}
    return {
        async setup(project) {
            builds = await buildVariants(options)
            project.provide(key, builds)
        },
        teardown() {
            removeAll(Object.values(builds))
            builds = {}
        },
    }
}
