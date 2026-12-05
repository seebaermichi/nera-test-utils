// §S7 "Plugin classes exist" of a theme: every plugin it styles is
// installed at the minor of its peer floor, and every class the theme
// styles is in that package's sources (a class built at render time by the
// source that builds it, §S8). Modelled on the five themes'
// `test/plugin-classes.test.js`.
import fs from 'node:fs'
import path from 'node:path'
import { listFiles } from '../files.js'
import { checkClassList, checkRootOption, escapeRegExp, isPlainObject, registerCases } from './suite.js'

const SUITE = 'pluginClassesSuite'
const RANGE = /^\^(\d+)\.(\d+)\.(\d+)$/
const PACKAGE = /^(@[a-z0-9-]+\/)?[a-z0-9][\w.-]*$/
const SOURCES = ['.pug', '.js', '.css']

function normalize({ root, plugins, computed = {} } = {}) {
    checkRootOption(SUITE, root)
    if (!isPlainObject(plugins) || Object.keys(plugins).length === 0) {
        throw new TypeError(
            `${SUITE}({ plugins }) expects the plugins the theme styles, ` +
                'as { \'@nera-static/plugin-tags\': { range: \'^3.4.1\', classes: [\'tag-cloud\'] } }, ' +
                `got ${JSON.stringify(plugins)}.`,
        )
    }
    for (const [name, plugin] of Object.entries(plugins)) {
        if (!PACKAGE.test(name)) {
            throw new TypeError(`${SUITE}({ plugins }) expects package names as keys, got ${JSON.stringify(name)}.`)
        }
        if (!isPlainObject(plugin) || typeof plugin.range !== 'string' || !RANGE.test(plugin.range)) {
            throw new TypeError(
                `${SUITE}({ plugins }): ${name} expects { range, classes } with a caret peer floor such as '^3.4.1', ` +
                    `got ${JSON.stringify(plugin)}.`,
            )
        }
        checkClassList(`${SUITE}({ plugins }): ${name}.classes`, plugin.classes, false)
    }
    if (!isPlainObject(computed) || !Object.values(computed).every((source) => source instanceof RegExp)) {
        throw new TypeError(
            `${SUITE}({ computed }) expects the classes a plugin builds at render time, ` +
                'each with a RegExp for the source that builds it, ' +
                `e.g. { 'nav__item': /\`\\$\\{navBlock\\}__item\`/ }, got ${JSON.stringify(computed)}.`,
        )
    }
    const known = new Set(Object.values(plugins).flatMap((p) => p.classes))
    const stray = Object.keys(computed).filter((name) => !known.has(name))
    if (stray.length > 0) {
        throw new TypeError(
            `${SUITE}({ computed }) lists ${stray.join(', ')}, which no plugin's classes list. ` +
                'A computed class is one of them.',
        )
    }
    return { root, plugins, computed }
}

// The plugins export only their entry, not ./package.json, so they are read
// from the theme's node_modules directly.
const packageDir = (root, name) => path.join(root, 'node_modules', ...name.split('/'))

function readVersion(root, name) {
    const file = path.join(packageDir(root, name), 'package.json')
    if (!fs.existsSync(file)) {
        return {
            problems: [
                `${name} is not installed: ${file} does not exist. ` +
                    'Add it as a devDependency at its peer floor and run npm install.',
            ],
        }
    }
    return { version: JSON.parse(fs.readFileSync(file, 'utf-8')).version, problems: [] }
}

/**
 * Case: the plugin is installed at the major and minor of its floor, with a
 * patch at or above the floor's (the lockfile may resolve a newer patch,
 * and a patch changes no class).
 */
function atFloor(opts, name) {
    const { version, problems } = readVersion(opts.root, name)
    if (problems.length > 0) return problems
    const [, major, minor, patch] = RANGE.exec(opts.plugins[name].range)
    const installed = /^(\d+)\.(\d+)\.(\d+)$/.exec(version)
    if (!installed || installed[1] !== major || installed[2] !== minor || Number(installed[3]) < Number(patch)) {
        return [
            `${name} is installed at ${version}, ` +
                `not at its peer floor ${major}.${minor}.${patch} (any patch from it). ` +
                'Pin the devDependency to the floor, so the test reads the classes the theme promises to support.',
        ]
    }
    return []
}

/**
 * Case: every class the theme styles is in the plugin's .pug/.js/.css
 * sources (its own node_modules aside), a computed one by its source.
 */
function hasClasses(opts, name) {
    const dir = packageDir(opts.root, name)
    if (!fs.existsSync(dir)) {
        return [
            `${name} is not installed: ${dir} does not exist. ` +
                'Add it as a devDependency at its peer floor and run npm install.',
        ]
    }
    const source = listFiles(dir, SOURCES).filter((file) => !file.startsWith('node_modules/'))
        .map((file) => fs.readFileSync(path.join(dir, file), 'utf-8')).join('\n')
    const problems = []
    for (const cls of opts.plugins[name].classes) {
        const pattern = opts.computed[cls] ?? new RegExp(`(^|[^\\w-])${escapeRegExp(cls)}(?![\\w-])`, 'm')
        if (!pattern.test(source)) {
            problems.push(opts.computed[cls]
                ? `${name}: no source matches ${pattern}, which builds ${cls}. ` +
                    'The plugin changed how it builds the class; update { computed }, or stop styling it.'
                : `${name} has no class ${cls} in its ${SOURCES.join('/')} files. ` +
                    'Stop styling it, or raise the peer floor to a version that renders it.')
        }
    }
    return problems
}

/**
 * The cases `pluginClassesSuite` registers, two per plugin, each a name and
 * a `check()` that returns the problems it found (empty when it holds).
 *
 * @param {object} options see `pluginClassesSuite`
 * @returns {{ name: string, check: () => string[] }[]}
 */
export function pluginClassesCases(options) {
    const opts = normalize(options)
    return Object.entries(opts.plugins).flatMap(([name, { range }]) => [
        { name: `${name}: installed at the peer floor ${range.slice(1)}`, check: () => atFloor(opts, name) },
        { name: `${name}: every class the theme styles is in the package`, check: () => hasClasses(opts, name) },
    ])
}

/**
 * Register the "Plugin classes exist" cases of a theme (§S7, §S8) in a
 * `describe('Plugin classes exist')`, two `it` per plugin, read from the
 * packages in `<root>/node_modules` (the files of their npm tarballs).
 *
 * Cases per plugin: installed at the major.minor of its floor, patch at or
 * above the floor's; every listed class is in its .pug/.js/.css sources as
 * a whole name, a `computed` one matched by its RegExp instead.
 *
 * @param {object} options
 * @param {string} options.root absolute root of the theme repo
 * @param {Record<string, { range: string, classes: string[] }>} options.plugins package → caret peer floor and the classes the theme styles
 * @param {Record<string, RegExp>} [options.computed] classes a plugin builds at render time → the source that builds them
 */
export function pluginClassesSuite(options) {
    registerCases('Plugin classes exist', pluginClassesCases(options))
}
