import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'
import { isInside } from '@nera-static/plugin-utils/urls'
import { isPlainObject } from '@nera-static/plugin-utils/values'

// A path below a root: not empty, not absolute, no `..` segment. Internal:
// the option checks of the suites share it; the entry point does not export it.
export const isRelative = (value) => typeof value === 'string' && value !== '' && !path.isAbsolute(value) && !value.split(/[\\/]/).includes('..')

// Every dir `tempDir` creates in this test file, removed once the file is
// done: after all its tests rather than after each, because suites create
// their site once in `beforeAll` and read it in several tests.
//
// The hook is registered when this module is evaluated, because vitest runs
// an `afterAll` only when it is registered while the test file is collected:
// one registered later, from a hook or a test, is accepted and silently never
// runs. Vitest evaluates this module once per test file (also when it is an
// external dependency in node_modules, as long as `isolate` is on, the
// default), so every test file gets its own registry. Outside a test file
// (a `globalSetup`, a plain script) there is no runner to register with, so
// `afterAll` throws; the dirs are then the caller's to remove.
const created = []

try {
    afterAll(() => {
        for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
    })
} catch {
    // Not inside a test file: see above.
}

/**
 * Create a fresh directory under `os.tmpdir()`, removed after the test file.
 *
 * The path is the real one: on macOS the tmpdir sits behind the
 * `/var` -> `/private/var` symlink, and `process.cwd()` inside the dir
 * reports the real path, so paths built from both sides would disagree in
 * `path.relative`.
 *
 * Called outside a test file (a `globalSetup`), the dir is not removed
 * automatically; remove it in the setup's teardown.
 *
 * @param {string} [prefix] start of the dir's name, no path separators
 * @returns {string} the absolute, realpath'd dir
 */
export function tempDir(prefix = 'nera-test-') {
    if (typeof prefix !== 'string' || prefix === '' || /[\\/]/.test(prefix)) {
        throw new TypeError(
            `tempDir(prefix) expects a non-empty name without path separators, got ${JSON.stringify(prefix)}. ` +
                'Pass e.g. tempDir(\'nera-sitemap-\'); the dir always goes under os.tmpdir().',
        )
    }
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
    created.push(dir)
    return dir
}

/**
 * Write files below `root`, creating parent dirs. A `null` value removes the
 * file or dir at that path instead (no error when it is already gone).
 *
 * @param {string} root absolute dir the paths are relative to
 * @param {Record<string, string | Uint8Array | null>} files relative path -> content
 * @returns {string} `root`, for chaining
 */
export function writeFiles(root, files) {
    if (typeof root !== 'string' || !path.isAbsolute(root)) {
        throw new TypeError(
            `writeFiles(root, files) expects an absolute root dir, got ${JSON.stringify(root)}. ` +
                'Pass the dir tempDir() returned.',
        )
    }
    if (!isPlainObject(files)) {
        throw new TypeError(
            'writeFiles(root, files) expects an object of { \'relative/path\': content | null }, ' +
                'e.g. { \'config/app.yaml\': \'name: Test\\n\' }.',
        )
    }

    for (const [rel, content] of Object.entries(files)) {
        const file = path.resolve(root, rel)
        if (!isInside(root, file, { self: false })) {
            throw new Error(
                `writeFiles: "${rel}" points outside ${root}. Use a path relative to the root, without "..".`,
            )
        }
        if (content === null) {
            fs.rmSync(file, { recursive: true, force: true })
            continue
        }
        if (typeof content !== 'string' && !(content instanceof Uint8Array)) {
            throw new TypeError(
                `writeFiles: the content of "${rel}" is ${typeof content}. ` +
                    'Pass a string, a Buffer, or null to remove the file.',
            )
        }
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, content)
    }
    return root
}

/**
 * Every file below `dir`, recursively, as sorted paths relative to `dir`
 * with `/` separators on every platform.
 *
 * @param {string} dir the dir to walk
 * @param {string[]} [extensions] keep only these extensions (`['.html']`); all files when omitted
 * @returns {string[]}
 */
export function listFiles(dir, extensions) {
    const isExtension = (ext) => typeof ext === 'string' && ext.startsWith('.')
    if (extensions !== undefined && !(Array.isArray(extensions) && extensions.every(isExtension))) {
        throw new TypeError(
            'listFiles(dir, extensions) expects extensions as an array like [\'.html\', \'.css\'], ' +
                `got ${JSON.stringify(extensions)}.`,
        )
    }

    const out = []
    const walk = (current) => {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
            const full = path.join(current, entry.name)
            if (entry.isDirectory()) walk(full)
            else if (!extensions || extensions.includes(path.extname(entry.name))) {
                out.push(path.relative(dir, full).split(path.sep).join('/'))
            }
        }
    }
    walk(dir)
    return out.sort()
}
