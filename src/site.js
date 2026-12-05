import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { vi } from 'vitest'
import { isPlainObject } from '@nera-static/plugin-utils/values'
import { resolveCore } from './core.js'
import { listFiles, tempDir, writeFiles } from './files.js'

// The files every `makeSite` site starts with, as the plugins' integration
// tests wrote them: an ESM package, a site with an origin (sitemap, feed and
// structured-data need one) and a layout that renders the page body.
const DEFAULT_FILES = Object.freeze({
    'package.json': JSON.stringify({ name: 'demo', private: true, type: 'module' }),
    'config/app.yaml': 'name: Demo\nlang: en\norigin: https://example.com/\n',
    'views/layout.pug': 'doctype html\nhtml\n  body\n    main!= content',
})

/**
 * The `folders` core's `run()` takes for the site at `root`, as `nera build`
 * passes them: `config`, `pages`, `views`, `assets`, `plugins` and `dist`
 * (`public/`).
 *
 * @param {string} root the site root
 * @returns {{ config: string, pages: string, views: string, assets: string, dist: string, plugins: string }}
 */
export function folders(root) {
    return {
        config: path.join(root, 'config'),
        pages: path.join(root, 'pages'),
        views: path.join(root, 'views'),
        assets: path.join(root, 'assets'),
        dist: path.join(root, 'public'),
        plugins: path.join(root, 'plugins'),
    }
}

/**
 * A throwaway Nera site under `os.tmpdir()`, removed after the test file.
 *
 * It starts with a `package.json`, a `config/app.yaml` (`name: Demo`,
 * `lang: en`, `origin: https://example.com/`) and a `views/layout.pug` that
 * renders `content` into `main`; `files` adds to them or overrides them, and
 * a `null` value removes a default. Each entry of `plugins` becomes the local
 * plugin `plugins/<name>/index.js`, which re-exports the given entry file, so
 * core loads the plugin under test the way a site loads its own plugins.
 *
 * @param {{ files?: Record<string, string | Uint8Array | null>, plugins?: Record<string, string> }} [options]
 *   `files`: relative path -> content; `plugins`: plugin name -> absolute path of its entry file
 * @returns {string} the site root
 */
export function makeSite({ files = {}, plugins = {} } = {}) {
    if (!isPlainObject(files)) {
        throw new TypeError(
            'makeSite({ files }) expects files as an object of { \'relative/path\': content | null }, e.g. { \'pages/index.md\': \'---\\nlayout: layout.pug\\n---\\n\' }.',
        )
    }
    if (!isPlainObject(plugins)) {
        throw new TypeError(
            'makeSite({ plugins }) expects an object of { name: entryFile }, e.g. { sitemap: path.resolve(import.meta.dirname, \'../index.js\') }.',
        )
    }

    const reexports = {}
    for (const [name, entry] of Object.entries(plugins)) {
        if (name === '' || /[\\/]/.test(name)) {
            throw new TypeError(
                `makeSite: the plugin name ${JSON.stringify(name)} is not a folder name. ` +
                    'Use a plain name such as \'sitemap\'; it becomes plugins/<name>/index.js.',
            )
        }
        if (typeof entry !== 'string' || !path.isAbsolute(entry)) {
            throw new TypeError(
                `makeSite: the entry file of plugin "${name}" must be an absolute path, ` +
                    `got ${JSON.stringify(entry)}. ` +
                    'Anchor it on the test file: path.resolve(import.meta.dirname, \'../index.js\').',
            )
        }
        if (!fs.existsSync(entry)) {
            throw new Error(`makeSite: the entry file of plugin "${name}" does not exist: ${entry}`)
        }
        reexports[`plugins/${name}/index.js`] = `export * from '${pathToFileURL(entry).href}'\n`
    }

    return writeFiles(tempDir('nera-site-'), { ...DEFAULT_FILES, ...reexports, ...files })
}

// Collect what `console[method]` writes during a build, each call's
// arguments joined with a space (as `captureConsole` and the copies do).
// A plain swap rather than `vi.spyOn`: a build usually runs in `beforeAll`,
// where the preset's `restoreMocks` does not reach, and a spy on a method the
// test already spies on would hand back that spy and restore it too early.
function collect(method) {
    const original = console[method]
    const lines = []
    console[method] = (...args) => {
        lines.push(args.join(' '))
    }
    return { lines, restore: () => (console[method] = original) }
}

/**
 * Build the site at `root` with core's real `run()`, from inside `root` the
 * way `nera build` runs it: plugins read their config relative to
 * `process.cwd()`. `console.log` and `console.warn` are silenced and
 * collected, each call's arguments joined with a space; `console.error`
 * passes through. The cwd and the console are restored even when the build
 * throws.
 *
 * Needs vitest's default `forks` pool: a worker thread (`pool: 'threads'`)
 * cannot change the cwd.
 *
 * @param {string} root the site root (from `makeSite`)
 * @returns {Promise<{ warnings: string[], logs: string[] }>}
 */
export async function buildSite(root) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || !fs.existsSync(root)) {
        throw new TypeError(
            `buildSite(root) expects the absolute path of an existing site, got ${JSON.stringify(root)}. ` +
                'Pass the dir makeSite() returned.',
        )
    }
    const { default: run } = await import(pathToFileURL(resolveCore('buildSite builds with')).href)

    const prev = process.cwd()
    try {
        process.chdir(root)
    } catch (err) {
        if (err.code !== 'ERR_WORKER_UNSUPPORTED_OPERATION') throw err
        throw new Error(
            'buildSite needs to run the build from inside the site, and a worker thread cannot change the cwd. Use vitest\'s default pool: remove pool: \'threads\' from vitest.config.js.',
            { cause: err },
        )
    }

    const log = collect('log')
    const warn = collect('warn')
    try {
        await run({ folders: folders(root) })
        return { warnings: warn.lines, logs: log.lines }
    } finally {
        warn.restore()
        log.restore()
        process.chdir(prev)
    }
}

/**
 * Point `process.cwd()` at a fresh temp dir holding `files`, for unit tests
 * of a hook that reads `config/<name>.yaml` relative to the cwd. Only
 * `process.cwd()` changes (a `vi.spyOn`, put back by the preset's
 * `restoreMocks` after the test), never the real cwd, so call it inside the
 * test or a `beforeEach`; from a `beforeAll` it would hold for the first
 * test only. Unlike `makeSite` there are no default files.
 *
 * @param {Record<string, string | Uint8Array | null>} [files] relative path -> content
 * @returns {string} the dir `process.cwd()` now returns
 */
export function useSiteCwd(files = {}) {
    const root = writeFiles(tempDir('nera-cwd-'), files)
    vi.spyOn(process, 'cwd').mockReturnValue(root)
    return root
}

/**
 * Read a built file from the site's `public/` dir.
 *
 * @param {string} root the site root
 * @param {string} rel path below `public/`, e.g. `'de/index.html'`
 * @returns {string} the file's text
 */
export function readPublic(root, rel) {
    const dist = path.join(root, 'public')
    try {
        return fs.readFileSync(path.join(dist, rel), 'utf-8')
    } catch (err) {
        if (err.code !== 'ENOENT') throw err
        const built = fs.existsSync(dist) ? listFiles(dist) : []
        throw new Error(
            built.length
                ? `readPublic: the build did not write public/${rel}. It wrote: ${built.join(', ')}.`
                : `readPublic: ${dist} is empty or missing. Build the site first: await buildSite(root).`,
            { cause: err },
        )
    }
}
