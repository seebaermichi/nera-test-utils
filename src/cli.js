import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { expect } from 'vitest'
import { tempDir } from './files.js'

// Every rule of `nera check` and `nera validate`, the opt-in ones included,
// as the starters' scaffold tests list them.
const STRICT_RULES = Object.freeze([
    'a11y-html-lang', 'a11y-title', 'a11y-h1', 'a11y-heading-skip', 'a11y-img-alt',
    'a11y-form-label', 'a11y-link-name', 'a11y-main', 'a11y-skip-link', 'a11y-nav-name',
    'a11y-duplicate-id', 'a11y-viewport-zoom', 'a11y-link-lang', 'a11y-target-blank',
    'a11y-reduced-motion', 'privacy-third-party', 'privacy-consent-leak', 'privacy-insecure',
    'privacy-storage', 'legal-imprint-link', 'legal-privacy-link', 'legal-outdated-law',
    'seo-jsonld', 'link-broken', 'link-anchor', 'link-image', 'link-language',
])

/**
 * A `config/validate.yaml` that turns every check rule on at `error` and
 * names the English imprint and privacy pages, for a scaffold test that the
 * site stays clean under the strictest settings. Write it into a site before
 * `expectCleanBuild(site)`.
 */
export const STRICT_VALIDATE = `rules:
${STRICT_RULES.map((rule) => `    ${rule}: error`).join('\n')}
legal:
    imprint:
        en: /imprint.html
    privacy:
        en: /privacy.html
`

// What a clean build never prints, on stdout or stderr: a warning from core,
// a plugin or the validator, a deprecation, an error mark, a missing views
// folder. The strictest of the starters' and themes' patterns.
const UNCLEAN_LOG = /warn|⚠|❌|deprecat|Views folder not found/i

const isDir = (dir) => typeof dir === 'string' && path.isAbsolute(dir) && fs.existsSync(dir) && fs.statSync(dir).isDirectory()

const CLI_PACKAGE = '@nera-static/nera'

/**
 * The name in `dir`'s own `package.json`, or null when it has none or the
 * file is missing or not JSON: only the CLI repo's identity is read here,
 * and a site's broken manifest is its build's business, not this check's.
 *
 * @param {string} dir the dir whose `package.json` to read
 * @returns {string | null}
 */
function packageName(dir) {
    try {
        const { name } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf-8'))
        return typeof name === 'string' ? name : null
    } catch {
        return null
    }
}

/**
 * The absolute bin file the `@nera-static/nera` manifest at `manifest`
 * names, with `hint` saying how to repair a manifest that names none.
 *
 * @param {string} manifest absolute path of the package's `package.json`
 * @param {string} hint the repair the error names
 * @returns {string}
 */
function binOf(manifest, hint) {
    const { bin } = JSON.parse(fs.readFileSync(manifest, 'utf-8'))
    const file = typeof bin === 'string' ? bin : bin?.nera
    if (typeof file !== 'string') throw new Error(`nera(): ${manifest} names no "nera" bin. ${hint}`)
    return path.join(path.dirname(manifest), file)
}

/**
 * The bin file of the `@nera-static/nera` for `root`: `root`'s own bin when
 * `root` is the CLI repo itself (its `package.json` is `@nera-static/nera`),
 * else the first `node_modules/@nera-static/nera` from `root` upwards, as
 * Node resolves a package, read without importing it.
 *
 * @param {string} root the dir to resolve from
 * @returns {string} absolute path of the CLI's bin file
 */
function resolveCli(root) {
    if (packageName(root) === CLI_PACKAGE) {
        return binOf(path.join(root, 'package.json'), 'Add it to the package\'s bin field: "bin": { "nera": "bin/nera.js" }')
    }
    for (let dir = root; ; dir = path.dirname(dir)) {
        const manifest = path.join(dir, 'node_modules', '@nera-static', 'nera', 'package.json')
        if (fs.existsSync(manifest)) return binOf(manifest, 'Reinstall it: npm install --save-dev @nera-static/nera')
        if (path.dirname(dir) === dir) break
    }
    throw new Error(
        `nera() runs the @nera-static/nera installed for ${root}, and there is none. ` +
            'Add it as a devDependency there (npm install --save-dev @nera-static/nera), ' +
            'or pass the repo root that has it: nera(cwd, args, { root: repoRoot }).',
    )
}

/**
 * Run the installed `nera` CLI in `cwd`, without colours (`NO_COLOR=1`,
 * `FORCE_COLOR=0`). Never rejects on a non-zero exit: the exit code is part
 * of the result.
 *
 * The CLI is the one installed for `root` (by default `cwd`), found from
 * there upwards as Node resolves a package. Pass the repo root when `cwd`
 * has no `node_modules` of its own, e.g. the temp dir `nera new` runs in.
 * A `root` that is the `@nera-static/nera` repo itself runs its own bin,
 * so the CLI's tests run the code under test.
 *
 * @param {string} cwd absolute dir to run in
 * @param {string[]} args CLI arguments, e.g. `['build', '--check']`
 * @param {{ root?: string }} [options] `root`: the dir whose `@nera-static/nera` runs
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
export async function nera(cwd, args, { root = cwd } = {}) {
    if (!isDir(cwd)) {
        throw new TypeError(
            `nera(cwd, args) expects cwd as the absolute path of an existing dir, got ${JSON.stringify(cwd)}.`,
        )
    }
    if (!Array.isArray(args) || !args.every((arg) => typeof arg === 'string')) {
        throw new TypeError(
            'nera(cwd, args) expects args as an array of strings, e.g. [\'build\', \'--check\'], ' +
                `got ${JSON.stringify(args)}.`,
        )
    }
    if (!isDir(root)) {
        throw new TypeError(
            'nera(cwd, args, { root }) expects root as the absolute path of an existing dir, ' +
                `got ${JSON.stringify(root)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'..\').',
        )
    }
    const cli = resolveCli(root)

    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [cli, ...args], {
            cwd,
            env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
        })
        let stdout = ''
        let stderr = ''
        child.stdout.on('data', (chunk) => (stdout += chunk))
        child.stderr.on('data', (chunk) => (stderr += chunk))
        child.on('error', reject)
        child.on('close', (code) => resolve({ code, stdout, stderr }))
    })
}

const describeRun = (args, cwd, { code, stdout, stderr }) =>
    `nera ${args.join(' ')} in ${cwd} exited ${code}.\n--- stdout\n${stdout}\n--- stderr\n${stderr}`

/**
 * Scaffold a site from the starter at `repoRoot` with `nera new --starter
 * <repoRoot> --yes --no-install`, offline, into a fresh temp dir, and link
 * the starter repo's `node_modules` into it, so the site builds with the
 * CLI, theme and plugins the repo installed.
 *
 * Inside a test file the temp dir is removed after the file; from a
 * `globalSetup`, remove `path.dirname(site)` in its teardown.
 *
 * @param {string} repoRoot absolute root of the starter repo (has `node_modules`)
 * @param {string} name the site's folder name
 * @param {string[]} [args] more `nera new` arguments, e.g. `['--name', 'Brot & Zeit', '--lang', 'de']`
 * @returns {Promise<string>} the site root
 */
export async function scaffoldStarter(repoRoot, name, args = []) {
    if (!isDir(repoRoot)) {
        throw new TypeError(
            'scaffoldStarter(repoRoot, name) expects repoRoot as the absolute path of the starter repo, ' +
                `got ${JSON.stringify(repoRoot)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'..\').',
        )
    }
    if (typeof name !== 'string' || name === '' || /[\\/]/.test(name)) {
        throw new TypeError(
            'scaffoldStarter(repoRoot, name) expects name as a folder name without path separators, ' +
                `got ${JSON.stringify(name)}.`,
        )
    }
    const modules = path.join(repoRoot, 'node_modules')
    if (!fs.existsSync(modules)) {
        throw new Error(
            `scaffoldStarter: ${repoRoot} has no node_modules to link into the site. Run npm install there first.`,
        )
    }

    const dir = tempDir('nera-starter-')
    const newArgs = ['new', name, '--starter', repoRoot, '--yes', '--no-install', ...args]
    const result = await nera(dir, newArgs, { root: repoRoot })
    if (result.code !== 0) {
        // No temp dir left behind, also in a globalSetup.
        fs.rmSync(dir, { recursive: true, force: true })
        throw new Error(`scaffoldStarter: ${describeRun(newArgs, dir, result)}`)
    }

    const site = path.join(dir, name)
    fs.symlinkSync(modules, path.join(site, 'node_modules'), 'dir')
    return site
}

/**
 * Assert that the site builds, checks and validates clean: `nera build
 * --check` and `nera validate` exit 0 and print "No problems found", their
 * `--json` forms report `{ ok: true, results: [] }`, and no build or check
 * output (stdout and stderr) holds a warning, a deprecation, an error mark
 * or "Views folder not found". Each failure names the command, the site and
 * its full output.
 *
 * @param {string} site absolute site root
 * @param {{ root?: string }} [options] passed to `nera()`
 * @returns {Promise<void>}
 */
export async function expectCleanBuild(site, options = {}) {
    for (const args of [['build', '--check'], ['validate']]) {
        const result = await nera(site, args, options)
        const out = `${result.stdout}\n${result.stderr}`
        const where = describeRun(args, site, result)
        expect(result.code, where).toBe(0)
        expect(out, where).toContain('No problems found')
        const unclean = `${where}\nThe output holds a warning or an error mark; fix what it names.`
        expect(out, unclean).not.toMatch(UNCLEAN_LOG)
    }

    for (const args of [['build', '--check', '--json'], ['validate', '--json']]) {
        const result = await nera(site, args, options)
        const where = describeRun(args, site, result)
        let json
        try {
            json = JSON.parse(result.stdout)
        } catch (err) {
            throw new Error(`expectCleanBuild: stdout is not JSON (${err.message}). ${where}`, { cause: err })
        }
        expect(json, where).toEqual({ ok: true, results: [] })
    }
}
