import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { captureConsole } from '../src/console.js'
import { resolveCore } from '../src/core.js'
import { listFiles, tempDir, writeFiles } from '../src/files.js'
import { buildSite, folders, makeSite, readPublic, useSiteCwd } from '../src/site.js'

const page = (frontmatter, body = 'Text.') => `---\n${frontmatter}\n---\n${body}\n`

// A local plugin that writes one console.log and one console.warn line with
// two arguments each, and one app value the layout prints.
const PLUGIN = [
    'export function getAppData({ app }) {',
    '    console.log(\'plugin-probe:\', \'log line\')',
    '    console.warn(\'plugin-probe:\', \'warn line\')',
    '    return { ...app, probe: \'from the plugin\' }',
    '}',
    '',
].join('\n')

const pluginEntry = () => path.join(writeFiles(tempDir('nera-site-plugin-'), { 'index.js': PLUGIN }), 'index.js')

const LAYOUT_WITH_PROBE = 'doctype html\nhtml\n  body\n    p.probe= app.probe\n    main!= content'

describe('resolveCore', () => {
    it('finds the installed core', () => {
        expect(resolveCore('x')).toMatch(/node_modules\/@nera-static\/core\/src\/index\.js$/)
    })

    it('names the helpers and says how to install core when it is missing', () => {
        const nowhere = path.join(tempDir('nera-site-'), 'index.js')

        expect(() => resolveCore('buildSite builds with', nowhere)).toThrow(
            'buildSite builds with @nera-static/core, which is not installed. Add it as a devDependency: npm install --save-dev @nera-static/core',
        )
    })
})

describe('folders', () => {
    it('returns the six folders nera build passes to run()', () => {
        expect(folders('/site')).toEqual({
            config: '/site/config',
            pages: '/site/pages',
            views: '/site/views',
            assets: '/site/assets',
            dist: '/site/public',
            plugins: '/site/plugins',
        })
    })
})

describe('makeSite', () => {
    it('writes the default package.json, app.yaml and layout into a fresh temp dir', () => {
        const root = makeSite()

        expect(path.basename(root)).toMatch(/^nera-site-/)
        expect(listFiles(root)).toEqual(['config/app.yaml', 'package.json', 'views/layout.pug'])
        expect(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'))).toEqual({
            name: 'demo',
            private: true,
            type: 'module',
        })
        expect(fs.readFileSync(path.join(root, 'config/app.yaml'), 'utf-8')).toBe(
            'name: Demo\nlang: en\norigin: https://example.com/\n',
        )
        expect(fs.readFileSync(path.join(root, 'views/layout.pug'), 'utf-8')).toBe(
            'doctype html\nhtml\n  body\n    main!= content',
        )
    })

    it('adds files, overrides a default and removes one with null', () => {
        const root = makeSite({
            files: {
                'pages/index.md': page('title: Home\nlayout: layout.pug'),
                'config/app.yaml': 'name: Other\n',
                'views/layout.pug': null,
            },
        })

        expect(listFiles(root)).toEqual(['config/app.yaml', 'package.json', 'pages/index.md'])
        expect(fs.readFileSync(path.join(root, 'config/app.yaml'), 'utf-8')).toBe('name: Other\n')
    })

    it('wires each plugin as a local re-export of its entry file', async () => {
        const entry = pluginEntry()
        const root = makeSite({ plugins: { probe: entry } })

        const reexport = path.join(root, 'plugins/probe/index.js')
        expect(fs.readFileSync(reexport, 'utf-8')).toBe(`export * from 'file://${entry}'\n`)
        expect(Object.keys(await import(reexport))).toEqual(['getAppData'])
    })

    it('lets files override a plugin re-export', () => {
        const root = makeSite({ plugins: { probe: pluginEntry() }, files: { 'plugins/probe/index.js': '// own\n' } })

        expect(fs.readFileSync(path.join(root, 'plugins/probe/index.js'), 'utf-8')).toBe('// own\n')
    })

    it('refuses files or plugins that are not an object', () => {
        expect(() => makeSite({ files: ['pages/index.md'] })).toThrow(/expects files as an object/)
        expect(() => makeSite({ plugins: 'sitemap' })).toThrow(/expects an object of \{ name: entryFile \}/)
        expect(() => makeSite({ files: new Map([['pages/index.md', '# Home\n']]) })).toThrow(/expects files as an object/)
    })

    it('accepts files without a prototype, as plugin-utils\' isPlainObject does', () => {
        const files = Object.assign(Object.create(null), { 'pages/index.md': '# Home\n' })

        expect(fs.readFileSync(path.join(makeSite({ files }), 'pages/index.md'), 'utf-8')).toBe('# Home\n')
    })

    it('refuses a plugin name with a path separator, a relative entry and a missing entry', () => {
        expect(() => makeSite({ plugins: { '../x': pluginEntry() } })).toThrow(/"\.\.\/x" is not a folder name/)
        expect(() => makeSite({ plugins: { probe: 'index.js' } })).toThrow(
            /entry file of plugin "probe" must be an absolute path, got "index\.js".*import\.meta\.dirname/,
        )
        expect(() => makeSite({ plugins: { probe: '/does/not/exist.js' } })).toThrow(
            'makeSite: the entry file of plugin "probe" does not exist: /does/not/exist.js',
        )
    })
})

describe('buildSite', () => {
    const site = () =>
        makeSite({
            plugins: { probe: pluginEntry() },
            files: {
                'views/layout.pug': LAYOUT_WITH_PROBE,
                'pages/index.md': page('title: Home\nlayout: layout.pug'),
                'pages/de/info.md': page('title: Info\nlayout: layout.pug\nlang: de'),
            },
        })

    it('builds with core\'s run() and returns warn and log lines, arguments joined with a space', async () => {
        const root = site()

        const { warnings, logs } = await buildSite(root)

        expect(warnings).toEqual(['plugin-probe: warn line'])
        expect(logs).toContain('plugin-probe: log line')
        expect(logs).toContain('✅ Found 2 page(s) to process')
        expect(readPublic(root, 'index.html')).toContain('<p class="probe">from the plugin</p>')
        expect(listFiles(path.join(root, 'public'))).toEqual(['de/info.html', 'index.html'])
    }, 30000)

    it('runs the build from inside the site, so plugins read config relative to the cwd', async () => {
        const entry = path.join(
            writeFiles(tempDir('nera-site-plugin-'), {
                'index.js': [
                    'import fs from \'node:fs\'',
                    'export function getAppData({ app }) {',
                    '    return { ...app, probe: fs.readFileSync(\'config/probe.txt\', \'utf-8\') + \' @ \' + process.cwd() }',
                    '}',
                    '',
                ].join('\n'),
            }),
            'index.js',
        )
        const root = makeSite({
            plugins: { probe: entry },
            files: {
                'config/probe.txt': 'site config',
                'views/layout.pug': LAYOUT_WITH_PROBE,
                'pages/index.md': page('title: Home\nlayout: layout.pug'),
            },
        })

        await buildSite(root)

        expect(readPublic(root, 'index.html')).toContain(`<p class="probe">site config @ ${root}</p>`)
    }, 30000)

    it('restores the cwd and the console after a build', async () => {
        const cwd = process.cwd()
        const { log, warn } = console

        await buildSite(site())

        expect(process.cwd()).toBe(cwd)
        expect(console.log).toBe(log)
        expect(console.warn).toBe(warn)
    }, 30000)

    it('restores the cwd and the console when the build throws, and rethrows', async () => {
        const cwd = process.cwd()
        const { log, warn } = console
        const root = makeSite({ files: { 'config/app.yaml': 'name: Demo\ntheme: not-installed\n' } })

        await expect(buildSite(root)).rejects.toThrow(/not-installed/)

        expect(process.cwd()).toBe(cwd)
        expect(console.log).toBe(log)
        expect(console.warn).toBe(warn)
    }, 30000)

    it('leaves a console spy of the test in place and out of the build\'s lines', async () => {
        const testWarnings = captureConsole('warn')
        console.warn('before')

        const { warnings } = await buildSite(site())
        console.warn('after')

        expect(warnings).toEqual(['plugin-probe: warn line'])
        expect(testWarnings()).toEqual(['before', 'after'])
    }, 30000)

    it('says to use the forks pool when the cwd cannot change', async () => {
        const err = Object.assign(new TypeError('process.chdir() is not supported in workers'), {
            code: 'ERR_WORKER_UNSUPPORTED_OPERATION',
        })
        vi.spyOn(process, 'chdir').mockImplementation(() => {
            throw err
        })

        await expect(buildSite(makeSite())).rejects.toThrow(
            /a worker thread cannot change the cwd\. Use vitest's default pool: remove pool: 'threads'/,
        )
    })

    it('refuses a root that is not an existing absolute dir', async () => {
        await expect(buildSite('site')).rejects.toThrow(/expects the absolute path of an existing site, got "site"/)
        await expect(buildSite('/does/not/exist')).rejects.toThrow(/got "\/does\/not\/exist"/)
    })
})

describe('useSiteCwd', () => {
    let previous

    it('points process.cwd() at a temp dir holding the files, without default files', () => {
        const real = process.cwd()

        const root = useSiteCwd({ 'config/sitemap.yaml': 'output: map.xml\n' })
        previous = root

        expect(process.cwd()).toBe(root)
        expect(path.basename(root)).toMatch(/^nera-cwd-/)
        expect(listFiles(root)).toEqual(['config/sitemap.yaml'])
        expect(fs.readFileSync(path.resolve(process.cwd(), 'config/sitemap.yaml'), 'utf-8')).toBe('output: map.xml\n')
        expect(real).not.toBe(root)
    })

    it('is undone after the test by the preset\'s restoreMocks', () => {
        expect(previous).toBeDefined()
        expect(process.cwd()).not.toBe(previous)
    })

    it('works with no files', () => {
        expect(listFiles(useSiteCwd())).toEqual([])
    })
})

describe('readPublic', () => {
    it('reads a file below public/', () => {
        const root = writeFiles(tempDir('nera-site-'), { 'public/de/index.html': '<p>de</p>' })

        expect(readPublic(root, 'de/index.html')).toBe('<p>de</p>')
    })

    it('names the missing file and lists what the build wrote', () => {
        const root = writeFiles(tempDir('nera-site-'), { 'public/index.html': '', 'public/a/b.css': '' })

        expect(() => readPublic(root, 'sitemap.xml')).toThrow(
            'readPublic: the build did not write public/sitemap.xml. It wrote: a/b.css, index.html.',
        )
    })

    it('says to build first when public/ is missing', () => {
        const root = tempDir('nera-site-')

        expect(() => readPublic(root, 'index.html')).toThrow(
            `readPublic: ${path.join(root, 'public')} is empty or missing. Build the site first: await buildSite(root).`,
        )
    })
})
