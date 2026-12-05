import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { isPlainObject } from '@nera-static/plugin-utils/values'
import { isRelative, listFiles } from './files.js'
import { makeSite } from './site.js'

// What a user's edited copy holds before a run: a publish that keeps it
// skipped the file, one that replaced it overwrote the edits.
const EDITED = '// edited by the site\n'

// The project shape plugin-utils' `validateNeraProject` accepts: makeSite's
// package.json (named `demo`, so neither the `dummy` test name nor a `nera…`
// name lets it through), its config/app.yaml and a pages/ folder.
const PROJECT_FILES = Object.freeze({ 'pages/index.md': '# Home\n' })

// Turns `project()` into a folder with a package.json and nothing else
// Nera needs.
const NOT_A_PROJECT = Object.freeze({ 'config/app.yaml': null, views: null, pages: null })

/**
 * Check the options once, so every case can trust them, and resolve the
 * paths the cases need.
 *
 * @param {object} options see `publishTemplateSuite`
 * @returns {{
 *     root: string, pluginName: string, templates: string[],
 *     assets: { from: string, to: string }[], bin: string, binPath: string,
 * }}
 */
function normalize({ root, pluginName, templates, assets = [], bin = 'bin/publish-template.js' } = {}) {
    if (typeof root !== 'string' || !path.isAbsolute(root) || !fs.existsSync(root)) {
        throw new TypeError(
            'publishTemplateSuite({ root }) expects the absolute path of the plugin repo, ' +
                `got ${JSON.stringify(root)}. ` +
                'Anchor it on the test file: path.resolve(import.meta.dirname, \'..\').',
        )
    }
    if (typeof pluginName !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(pluginName)) {
        throw new TypeError(
            'publishTemplateSuite({ pluginName }) expects the vendor folder name, e.g. \'plugin-search\' ' +
                `(templates land in views/vendor/<pluginName>/), got ${JSON.stringify(pluginName)}.`,
        )
    }
    if (!Array.isArray(templates) || templates.length === 0 || !templates.every(isRelative)) {
        throw new TypeError(
            'publishTemplateSuite({ templates }) expects a non-empty array of paths relative to views/, ' +
                `e.g. ['search.pug', 'partials/tag-cloud.pug'], got ${JSON.stringify(templates)}.`,
        )
    }
    const isAsset = (asset) => isPlainObject(asset) && isRelative(asset.from) && isRelative(asset.to)
    if (!Array.isArray(assets) || !assets.every(isAsset)) {
        throw new TypeError(
            'publishTemplateSuite({ assets }) expects an array of { from, to }: from relative to the repo root, ' +
                'to relative to the site\'s assets folder, ' +
                `e.g. [{ from: 'views/probe.js', to: 'js/probe.js' }], got ${JSON.stringify(assets)}.`,
        )
    }
    if (!isRelative(bin)) {
        throw new TypeError(
            'publishTemplateSuite({ bin }) expects a path relative to the repo root, e.g. \'bin/publish-template.js\', ' +
                `got ${JSON.stringify(bin)}.`,
        )
    }
    const binPath = path.join(root, bin)
    if (!fs.existsSync(binPath)) {
        throw new Error(
            `publishTemplateSuite: the bin ${binPath} does not exist. ` +
                `Pass the script \`npm run publish-template\` runs as { bin }, relative to ${root}.`,
        )
    }
    return { root, pluginName, templates, assets, bin, binPath }
}

/**
 * A fresh Nera project, optionally made into something else by `files`.
 *
 * @param {Record<string, string | null>} [files] more files, or `null` to remove one
 * @returns {string} the project root
 */
const project = (files = {}) => makeSite({ files: { ...PROJECT_FILES, ...files } })

/**
 * Run the plugin's bin in `cwd` the way `npm run publish-template` does.
 *
 * @param {{ bin: string, binPath: string }} options the normalized options
 * @param {string} cwd the project to run in
 * @param {string[]} [args] e.g. `['--force']`
 * @returns {{ code: number | null, describe: string }} the exit code, and the command with its output for a problem
 */
function runBin({ bin, binPath }, cwd, args = []) {
    const result = spawnSync(process.execPath, [binPath, ...args], {
        cwd,
        encoding: 'utf-8',
        env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    })
    const output = `--- stdout\n${result.stdout ?? ''}\n--- stderr\n${result.stderr ?? ''}${result.error ? `\n--- error\n${result.error.message}` : ''}`
    return { code: result.status, describe: `node ${[bin, ...args].join(' ')} in ${cwd} exited ${result.status}.\n${output}` }
}

// Where each published file lands, relative to the project: the views and
// assets folders are the root ones, or `theme/…` on a themed site.
const templateTargets = ({ pluginName, templates }, prefix = '') =>
    templates.map((template) => ({
        source: `views/${template}`,
        target: `${prefix}views/vendor/${pluginName}/${template}`,
    }))
const assetTargets = ({ assets }, prefix = '') =>
    assets.map(({ from, to }) => ({ source: from, target: `${prefix}assets/${to}` }))

/**
 * Problems with the published copies: a target that is missing or that does
 * not hold its source byte for byte.
 *
 * @returns {string[]}
 */
function copyProblems(options, dir, targets, why) {
    const problems = []
    for (const { source, target } of targets) {
        const sourcePath = path.join(options.root, source)
        const targetPath = path.join(dir, target)
        if (!fs.existsSync(sourcePath)) {
            problems.push(
                `${sourcePath} does not exist, yet the suite lists it. ` +
                    'Ship the file in the package, or remove it from the suite\'s templates/assets.',
            )
        } else if (!fs.existsSync(targetPath)) {
            problems.push(`${target} was not published ${why}. ${options.bin} must copy ${source} there.`)
        } else if (!fs.readFileSync(targetPath).equals(fs.readFileSync(sourcePath))) {
            problems.push(`${target} does not hold ${source} ${why}. ${options.bin} must copy the file unchanged.`)
        }
    }
    return problems
}

/**
 * A project whose targets already hold a site's edited copies.
 */
const editedProject = (targets) => project(Object.fromEntries(targets.map(({ target }) => [target, EDITED])))

/**
 * Problems with edited copies a run without `--force` must have kept.
 *
 * @param {string} dir the project
 * @param {{ target: string }[]} targets the edited files
 * @param {string} fix what the bin should do instead
 * @returns {string[]}
 */
const lostEdits = (dir, targets, fix) =>
    targets
        .filter(({ target }) => {
            const file = path.join(dir, target)
            return !fs.existsSync(file) || fs.readFileSync(file, 'utf-8') !== EDITED
        })
        .map(({ target }) =>
            `${target} was overwritten or removed without --force, so the site's edits are lost. ${fix}`)

const exitProblem = (run, expected) =>
    run.code === 0 ? [] : [`${run.describe}\nExpected exit 0 ${expected}; fix what the output names.`]

/**
 * Case: in a Nera project the bin publishes every template into
 * `views/vendor/<pluginName>/`, unchanged.
 */
function publishesEveryTemplate(options) {
    const dir = project()
    const run = runBin(options, dir)
    return [...exitProblem(run, 'in a Nera project'), ...copyProblems(options, dir, templateTargets(options), 'in a Nera project')]
}

/**
 * Case: a vendor folder the site already has is left alone without `--force`.
 */
function skipsExistingTemplates(options) {
    const targets = templateTargets(options)
    const dir = editedProject(targets)
    const run = runBin(options, dir)
    return [
        ...exitProblem(run, 'when the templates already exist (a skip is no error)'),
        ...lostEdits(dir, targets, 'Publish over an existing copy only when --force is given (publishTemplates({ force: process.argv.includes(\'--force\') })).'),
    ]
}

/**
 * Case: `--force` replaces the site's copies with the shipped templates.
 */
function overwritesTemplatesWithForce(options) {
    const targets = templateTargets(options)
    const dir = editedProject(targets)
    const run = runBin(options, dir, ['--force'])
    return [...exitProblem(run, 'with --force'), ...copyProblems(options, dir, targets, 'with --force over an edited copy')]
}

/**
 * Case: outside a Nera project (a package.json, no config/app.yaml, no
 * pages/) the bin exits non-zero and writes nothing.
 */
function refusesOutsideProject(options) {
    const dir = project(NOT_A_PROJECT)
    const before = listFiles(dir)
    const run = runBin(options, dir, ['--force'])
    const problems = []
    if (run.code === 0) {
        problems.push(
            `${run.describe}\n` +
                'Expected a non-zero exit outside a Nera project (a package.json without config/app.yaml and pages/). ' +
                'Check the project first, as publishTemplates does with validateNeraProject().',
        )
    }
    const written = listFiles(dir).filter((file) => !before.includes(file))
    if (written.length > 0) {
        problems.push(`${options.bin} wrote ${written.join(', ')} outside a Nera project. Check the project before copying anything.`)
    }
    return problems
}

/**
 * Case: on a themed site (a local `theme/` folder) templates go to
 * `theme/views/vendor/…` and assets to `theme/assets/…`, where the build
 * looks, and nothing into the root `views/` or `assets/`.
 */
function publishesIntoTheme(options) {
    const dir = project({ 'theme/views/layout.pug': 'main!= content\n' })
    const before = listFiles(dir)
    const run = runBin(options, dir)
    const why = 'on a themed site (a theme/ folder)'
    const problems = [
        ...exitProblem(run, why),
        ...copyProblems(options, dir, [...templateTargets(options, 'theme/'), ...assetTargets(options, 'theme/')], `${why}; resolve the folder with plugin-utils >= 1.5.0 (publishTemplates, publishAsset), as the build does`),
    ]
    const stray = listFiles(dir).filter((file) => !before.includes(file) && /^(views|assets)\//.test(file))
    if (stray.length > 0) {
        problems.push(`${options.bin} wrote ${stray.join(', ')} into the root folders ${why}, where the build never looks. Publish through plugin-utils >= 1.5.0, which resolves theme/views and theme/assets.`)
    }
    return problems
}

/**
 * The three cases of one `assets` entry: copied, an existing copy skipped,
 * overwritten with `--force`.
 */
function assetCases(options, asset) {
    const [target] = assetTargets({ assets: [asset] })
    return [
        {
            name: `copies ${asset.from} to assets/${asset.to}`,
            check: () => {
                const dir = project()
                const run = runBin(options, dir)
                return [...exitProblem(run, 'in a Nera project'), ...copyProblems(options, dir, [target], 'in a Nera project')]
            },
        },
        {
            name: `skips an existing assets/${asset.to}`,
            check: () => {
                const dir = editedProject([target])
                const run = runBin(options, dir)
                return [
                    ...exitProblem(run, `when assets/${asset.to} already exists (a skip is no error)`),
                    ...lostEdits(dir, [target], 'Copy it with publishAsset({ force: process.argv.includes(\'--force\') }), which skips an existing file.'),
                ]
            },
        },
        {
            name: `overwrites assets/${asset.to} with --force`,
            check: () => {
                const dir = editedProject([target])
                const run = runBin(options, dir, ['--force'])
                return [...exitProblem(run, 'with --force'), ...copyProblems(options, dir, [target], 'with --force over an edited copy')]
            },
        },
    ]
}

/**
 * The cases `publishTemplateSuite` registers, each a name and a `check()`
 * that runs the plugin's real bin in a fresh temp project and returns the
 * problems it found (empty when the case holds). Every problem names the
 * file, what is wrong with it and what to change.
 *
 * @param {object} options see `publishTemplateSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function publishTemplateCases(options) {
    const opts = normalize(options)
    return [
        {
            name: `publishes every template to views/vendor/${opts.pluginName}`,
            check: () => publishesEveryTemplate(opts),
        },
        { name: 'skips existing templates without --force', check: () => skipsExistingTemplates(opts) },
        { name: 'overwrites existing templates with --force', check: () => overwritesTemplatesWithForce(opts) },
        { name: 'refuses to publish outside a Nera project', check: () => refusesOutsideProject(opts) },
        { name: 'publishes into theme/ on a themed site', check: () => publishesIntoTheme(opts) },
        ...opts.assets.flatMap((asset) => assetCases(opts, asset)),
    ]
}

/**
 * Register the publish-template test cases of a plugin: one `it` per case
 * in a `describe('publish-template')`, each running the plugin's real bin
 * (`node <bin>`) in a fresh temp Nera project.
 *
 * Cases: publishes every template; skips existing templates without
 * `--force`; overwrites them with `--force`; refuses outside a Nera project
 * (non-zero exit, nothing written); publishes into `theme/` on a themed
 * site. For each `assets` entry three more: copies it, skips an existing
 * copy, overwrites it with `--force`.
 *
 * @param {object} options
 * @param {string} options.root absolute root of the plugin repo
 * @param {string} options.pluginName the vendor folder, e.g. `'plugin-search'`
 * @param {string[]} options.templates the published templates, relative to `<root>/views/`
 * @param {{ from: string, to: string }[]} [options.assets] files the bin copies into the site's assets folder:
 *   `from` relative to `root`, `to` relative to the assets folder
 * @param {string} [options.bin] the publish script relative to `root`, default `'bin/publish-template.js'`
 */
export function publishTemplateSuite(options) {
    const cases = publishTemplateCases(options)
    describe('publish-template', () => {
        for (const { name, check } of cases) {
            it(name, () => {
                expect(check()).toEqual([])
            })
        }
    })
}
