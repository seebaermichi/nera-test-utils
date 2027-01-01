import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { listFiles, tempDir, writeFiles } from '../src/files.js'
import { appendYaml, buildVariants, mirrorFixture, themeGlobalSetup } from '../src/theme/index.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const TIMEOUT = 60000

const LAYOUT = [
    'doctype html',
    'html(lang="en")',
    '  head',
    '    title= meta.title',
    '    link(rel="stylesheet" href="/css/theme.css")',
    '  body',
    '    main#main!= content',
    '',
].join('\n')

// A local plugin that appends the cwd of its build to `.nera-cache/log`,
// as plugin-images fills its cache, so a test can tell which build a cache
// came from.
const CACHE_PLUGIN = [
    'import fs from \'node:fs\'',
    'export function getAppData({ app }) {',
    '    fs.mkdirSync(\'.nera-cache\', { recursive: true })',
    '    fs.appendFileSync(\'.nera-cache/log\', process.cwd() + \'\\n\')',
    '    return app',
    '}',
    '',
].join('\n')

// A theme repo in a temp dir: a theme at the root (views/, package.json,
// node_modules) and its fixture in test/site, with what a local build
// leaves there (public/, node_modules/, the cache, a search index).
function themeRepo(extra = {}) {
    const root = writeFiles(tempDir('nera-fixture-repo-'), {
        'package.json': JSON.stringify({ name: '@nera-static/theme-probe', version: '1.0.0', type: 'module' }),
        'views/layouts/layout.pug': LAYOUT,
        'assets/css/theme.css': 'body { margin: 0; }\n',
        'test/site/package.json': JSON.stringify({ name: 'fixture', private: true, type: 'module' }),
        'test/site/config/app.yaml': 'name: Probe\nlang: en\ntheme: ../..\n',
        'test/site/pages/index.md': '---\ntitle: Home\nlayout: layouts/layout.pug\n---\n\n# Home\n',
        'test/site/public/stale.html': 'stale',
        'test/site/node_modules/x/index.js': '',
        'test/site/.nera-cache/log': 'committed\n',
        'test/site/theme/assets/search-index.json': '[]',
        'test/site/theme/assets/search-index.de.json': '[]',
        'test/site/theme/assets/keep.json': '{}',
        ...extra,
    })
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(root, 'node_modules'), 'dir')
    return root
}

const withCachePlugin = () =>
    themeRepo({
        'test/site/config/app.yaml': 'name: Probe\nlang: en\ntheme: ../..\nfolders:\n    plugins: ./plugins\n',
        'test/site/plugins/cache/index.js': CACHE_PLUGIN,
    })

const appYaml = (site) => fs.readFileSync(path.join(site, 'config/app.yaml'), 'utf-8')

const lines = (file) => fs.readFileSync(file, 'utf-8').trim().split('\n')

describe('mirrorFixture', () => {
    it('links the repo entries next to a copy of the fixture, without its build output', () => {
        const root = themeRepo()

        const { base, site } = mirrorFixture({ root, name: 'default' })

        expect(path.basename(base)).toMatch(/^nera-mirror-default-/)
        expect(site).toBe(path.join(base, 'test/site'))
        for (const entry of ['views', 'assets', 'package.json', 'node_modules']) {
            expect(fs.readlinkSync(path.join(base, entry)), entry).toBe(path.join(root, entry))
        }
        // The repo has no config/: nothing to link.
        expect(fs.existsSync(path.join(base, 'config'))).toBe(false)
        expect(listFiles(site).filter((file) => !file.startsWith('node_modules/'))).toEqual(
            ['config/app.yaml', 'package.json', 'pages/index.md', 'theme/assets/keep.json'],
        )
    })

    it('installs the theme as a package when the fixture names the repo by path', () => {
        const root = themeRepo()

        const { site } = mirrorFixture({ root, name: 'package' })

        expect(fs.readlinkSync(path.join(site, 'node_modules/@nera-static/theme-probe'))).toBe(root)
        expect(appYaml(site)).toBe('name: Probe\nlang: en\ntheme: \'@nera-static/theme-probe\'\n')
        expect(appYaml(path.join(root, 'test/site'))).toBe('name: Probe\nlang: en\ntheme: ../..\n')
    })

    it('reads a quoted theme path and keeps the comment behind it', () => {
        const root = themeRepo({ 'test/site/config/app.yaml': 'theme: "../../" # by path\nname: Probe\n' })

        const { site } = mirrorFixture({ root, name: 'quoted' })

        expect(appYaml(site)).toBe('theme: \'@nera-static/theme-probe\' # by path\nname: Probe\n')
    })

    it.each([
        ['another theme', 'theme: blog\n', '@nera-static/theme-probe'],
        ['a folder in the site', 'theme: ./themes/own\n', '@nera-static/theme-probe'],
        ['no theme', 'name: Probe\n', '@nera-static/theme-probe'],
        ['a repo whose name is not scoped', 'theme: ../..\n', 'theme-probe'],
    ])('leaves a fixture with %s as it is', (_, app, name) => {
        const root = themeRepo({ 'package.json': JSON.stringify({ name }), 'test/site/config/app.yaml': app })

        const { site } = mirrorFixture({ root, name: 'asis' })

        expect(appYaml(site)).toBe(app)
        expect(fs.existsSync(path.join(site, 'node_modules'))).toBe(false)
    })

    it('copies the cache when asked to', () => {
        const { site } = mirrorFixture({ root: themeRepo(), name: 'warm', cache: true })

        expect(lines(path.join(site, '.nera-cache/log'))).toEqual(['committed'])
    })

    it('lets mutate change the copy, never the fixture', () => {
        const root = themeRepo()
        const mutate = vi.fn((site) => appendYaml(site, 'app.yaml', 'base_path: /sub'))

        const { site } = mirrorFixture({ root, name: 'sub', mutate })

        expect(mutate).toHaveBeenCalledWith(site)
        expect(appYaml(site)).toBe('name: Probe\nlang: en\ntheme: \'@nera-static/theme-probe\'\n\nbase_path: /sub\n')
        expect(appYaml(path.join(root, 'test/site'))).toBe('name: Probe\nlang: en\ntheme: ../..\n')
    })

    it('mirrors a fixture at another path', () => {
        const root = themeRepo({ 'fixtures/demo/config/app.yaml': 'name: Demo\n' })

        const { base, site } = mirrorFixture({ root, name: 'demo', fixture: 'fixtures/demo' })

        expect(site).toBe(path.join(base, 'fixtures/demo'))
        expect(listFiles(site)).toEqual(['config/app.yaml'])
    })

    it('removes the mirror when mutate throws or returns a promise', () => {
        const root = themeRepo()
        const seen = []

        expect(() => mirrorFixture({ root, name: 'x', mutate: (site) => { seen.push(site); throw new Error('boom') } })).toThrow('boom')
        expect(() => mirrorFixture({ root, name: 'y', mutate: async (site) => seen.push(site) })).toThrow(
            /mutate \}\) of "y" returned a promise\. Make it synchronous/,
        )
        expect(seen).toHaveLength(2)
        for (const site of seen) expect(fs.existsSync(path.dirname(path.dirname(site))), site).toBe(false)
    })

    it('refuses a root, name, mutate or fixture it cannot use', () => {
        const root = themeRepo()

        expect(() => mirrorFixture({ root: 'repo', name: 'x' })).toThrow(/expects root as the absolute path of the theme repo, got "repo"/)
        expect(() => mirrorFixture({ root, name: 'a/b' })).toThrow(/expects a plain name such as 'default'/)
        expect(() => mirrorFixture({ root, name: 'x', mutate: 'append' })).toThrow(/expects a function \(site\) => void/)
        expect(() => mirrorFixture({ root, name: 'x', fixture: '../elsewhere' })).toThrow(/expects fixture as a path inside the repo/)
        expect(() => mirrorFixture({ root, name: 'x', fixture: 'test/none' })).toThrow(`the fixture ${path.join(root, 'test/none')} does not exist`)
    })
})

describe('appendYaml', () => {
    it('appends lines to a config file and refuses a missing one', () => {
        const site = writeFiles(tempDir('nera-fixture-'), { 'config/app.yaml': 'name: A' })

        appendYaml(site, 'app.yaml', 'lang: de')

        expect(fs.readFileSync(path.join(site, 'config/app.yaml'), 'utf-8')).toBe('name: A\nlang: de\n')
        expect(() => appendYaml(site, 'theme.yaml', 'x: 1')).toThrow(/config\/theme\.yaml does not exist\. Write the whole file/)
    })
})

describe('buildVariants', () => {
    it('builds, validates and checks each variant in its own mirror', async () => {
        const root = themeRepo()

        const builds = await buildVariants({
            root,
            variants: { default: null, sub: (site) => appendYaml(site, 'app.yaml', 'base_path: /sub') },
        })

        expect(Object.keys(builds)).toEqual(['default', 'sub'])
        for (const [name, build] of Object.entries(builds)) {
            expect(build.name).toBe(name)
            expect(build.site).toBe(path.join(build.base, 'test/site'))
            expect(build.public).toBe(path.join(build.site, 'public'))
            expect(build.build.code, build.build.stderr).toBe(0)
            expect(build.build.stdout).toContain('HTML created: /index.html')
            expect(JSON.parse(build.validate.stdout)).toEqual({ ok: true, results: [] })
            expect(JSON.parse(build.check.stdout)).toHaveProperty('ok')
            expect(listFiles(build.public)).toContain('index.html')
        }
        expect(builds.default.base).not.toBe(builds.sub.base)
        expect(fs.readFileSync(path.join(builds.default.public, 'index.html'), 'utf-8')).toContain('href="/css/theme.css"')
        expect(fs.readFileSync(path.join(builds.sub.public, 'index.html'), 'utf-8')).toContain('href="/sub/css/theme.css"')
        // The fixture's own build output is left alone.
        expect(listFiles(path.join(root, 'test/site/public'))).toEqual(['stale.html'])
    }, TIMEOUT)

    it('builds without the fixture\'s cache and leaves it alone by default', async () => {
        const root = withCachePlugin()

        const builds = await buildVariants({ root, variants: { default: null, other: null } })

        for (const build of Object.values(builds)) {
            expect(lines(path.join(build.site, '.nera-cache/log')), build.name).toEqual([build.site])
        }
        expect(lines(path.join(root, 'test/site/.nera-cache/log'))).toEqual(['committed'])
    }, TIMEOUT)

    it('with warmCache, builds the first variant alone and hands its cache to the fixture and the rest', async () => {
        const root = withCachePlugin()

        const builds = await buildVariants({ root, variants: { default: null, a: null, b: null }, warmCache: true })

        const first = builds.default.site
        expect(lines(path.join(first, '.nera-cache/log'))).toEqual(['committed', first])
        expect(lines(path.join(root, 'test/site/.nera-cache/log'))).toEqual(['committed', first])
        for (const name of ['a', 'b']) {
            expect(lines(path.join(builds[name].site, '.nera-cache/log')), name).toEqual(['committed', first, builds[name].site])
        }
    }, TIMEOUT)

    it('keeps a failing build as a result', async () => {
        const builds = await buildVariants({
            root: themeRepo(),
            variants: { broken: (site) => writeFiles(site, { 'config/app.yaml': 'name: Probe\ntheme: ./missing\n' }) },
        })

        expect(builds.broken.build.code).not.toBe(0)
        expect(`${builds.broken.build.stdout}${builds.broken.build.stderr}`).toContain('missing')
    }, TIMEOUT)

    it('removes every mirror and rethrows when a variant cannot be made', async () => {
        const seen = []

        await expect(
            buildVariants({
                root: themeRepo(),
                variants: {
                    ok: (site) => seen.push(site),
                    bad: (site) => {
                        seen.push(site)
                        throw new Error('mutate failed')
                    },
                },
            }),
        ).rejects.toThrow('mutate failed')
        expect(seen).toHaveLength(2)
        for (const site of seen) expect(fs.existsSync(path.dirname(path.dirname(site))), site).toBe(false)
    }, TIMEOUT)

    it('refuses a root, variants or fixture it cannot use', async () => {
        const root = themeRepo()

        await expect(buildVariants({ root: 'repo', variants: { default: null } })).rejects.toThrow(/expects root as the absolute path/)
        await expect(buildVariants({ root, variants: {} }))
            .rejects.toThrow(/expects an object of \{ name: mutate \| null \} with at least one entry/)
        await expect(buildVariants({ root, variants: { default: null }, fixture: 'nope' })).rejects.toThrow(/the fixture .*nope does not exist/)
    })
})

describe('themeGlobalSetup', () => {
    it('provides the builds under the key and removes every mirror in teardown', async () => {
        const project = { provide: vi.fn() }
        const { setup, teardown } = themeGlobalSetup({ root: themeRepo(), variants: { default: null, other: null }, key: 'variants' })

        await setup(project)

        expect(project.provide).toHaveBeenCalledTimes(1)
        const [key, builds] = project.provide.mock.calls[0]
        expect(key).toBe('variants')
        expect(Object.keys(builds)).toEqual(['default', 'other'])
        const bases = Object.values(builds).map((build) => build.base)
        for (const base of bases) expect(fs.existsSync(base)).toBe(true)

        teardown()

        for (const base of bases) expect(fs.existsSync(base), base).toBe(false)
    }, TIMEOUT)

    it('provides under builds by default, and a teardown without setup does nothing', async () => {
        const project = { provide: vi.fn() }
        const { setup, teardown } = themeGlobalSetup({ root: themeRepo(), variants: { default: null } })

        expect(() => teardown()).not.toThrow()
        await setup(project)
        expect(project.provide.mock.calls[0][0]).toBe('builds')
        teardown()
    }, TIMEOUT)

    it('refuses a key that is not a name', () => {
        expect(() => themeGlobalSetup({ key: '' })).toThrow(/expects the name the tests inject, e\.g\. 'builds', got ""/)
    })
})
