import fs from 'node:fs'
import { createRequire } from 'node:module'

// Core's frontmatter options (`@nera-static/core` src/core.js,
// FRONTMATTER_OPTIONS): unquoted dates become Date objects, `<<` merge keys
// work and a repeated key takes the last value. Core does not export them, so
// test/yaml.test.js checks this copy against what core's getPagesData parses.
const FRONTMATTER_OPTIONS = Object.freeze({
    schema: 'core',
    customTags: Object.freeze(['timestamp']),
    merge: true,
    uniqueKeys: false,
})

/**
 * Load the `yaml` package core itself depends on, resolved from core's own
 * location, so a test parses exactly as the build does and the consumer needs
 * no `yaml` dependency of its own.
 *
 * Core is resolved from `from`, by default this package's own location: core
 * is a peer dependency, which npm installs next to this package in the
 * consumer's tree, so that is the consumer's core, not a copy of ours.
 *
 * @param {string | URL} [from] where to resolve `@nera-static/core` from
 * @returns {typeof import('yaml')}
 */
export function loadCoreYaml(from = import.meta.url) {
    let corePath
    try {
        corePath = createRequire(from).resolve('@nera-static/core')
    } catch (err) {
        if (err.code !== 'MODULE_NOT_FOUND') throw err
        throw new Error(
            'parseYaml, loadYaml and frontmatter parse with the yaml package of @nera-static/core, which is not installed. Add it as a devDependency: npm install --save-dev @nera-static/core',
            { cause: err },
        )
    }
    return createRequire(corePath)('yaml')
}

let yaml

// Resolved on the first call, so importing the package never needs core.
const coreYaml = () => (yaml ??= loadCoreYaml())

/**
 * Parse YAML text the way core reads `config/*.yaml` (yaml's defaults).
 *
 * @param {string} text YAML source
 * @returns {unknown} the parsed value (`null` for an empty document)
 */
export function parseYaml(text) {
    if (typeof text !== 'string') {
        throw new TypeError(`parseYaml(text) expects a string, got ${typeof text}. To read a file, use loadYaml(file).`)
    }
    return coreYaml().parse(text)
}

/**
 * Read and parse a YAML file. A parse error names the file.
 *
 * @param {string} file path of the YAML file
 * @returns {unknown} the parsed value (`null` for an empty file)
 */
export function loadYaml(file) {
    const text = fs.readFileSync(file, 'utf-8')
    try {
        return parseYaml(text)
    } catch (err) {
        throw new Error(`loadYaml: ${file} is not valid YAML: ${err.message}`, { cause: err })
    }
}

/**
 * A page's frontmatter, found and parsed as core does: the block between a
 * `---` first line and the next `---` line (or the end of the file), with
 * core's options, so YAML dates become Date objects.
 *
 * @param {string} file path of the Markdown page
 * @returns {Record<string, unknown>} the frontmatter, `{}` when the page has none
 */
export function frontmatter(file) {
    // Line breaks as markdown-it normalises them for core: \r\n, \r or \n.
    const lines = fs.readFileSync(file, 'utf-8').split(/\r\n?|\n/)
    if (lines[0] !== '---') return {}

    const end = lines.indexOf('---', 1)
    const block = lines.slice(1, end === -1 ? lines.length : end).join('\n')
    try {
        return coreYaml().parse(block, FRONTMATTER_OPTIONS) || {}
    } catch (err) {
        throw new Error(`frontmatter: the frontmatter of ${file} is not valid YAML: ${err.message}`, { cause: err })
    }
}
