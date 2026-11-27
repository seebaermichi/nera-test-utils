import fs from 'node:fs'
import { createRequire } from 'node:module'
import { FRONTMATTER_OPTIONS, splitFrontmatter } from '@nera-static/plugin-utils/frontmatter'
import { resolveCore } from './core.js'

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
    const corePath = resolveCore('parseYaml, loadYaml and frontmatter parse with the yaml package of', from)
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
 * core's options, so YAML dates become Date objects. Fence rule and options
 * are plugin-utils' (`splitFrontmatter`, `FRONTMATTER_OPTIONS`), the parser
 * is core's own `yaml`.
 *
 * @param {string} file path of the Markdown page
 * @returns {Record<string, unknown>} the frontmatter, `{}` when the page has none
 */
export function frontmatter(file) {
    const split = splitFrontmatter(fs.readFileSync(file, 'utf-8'))
    if (!split) return {}

    try {
        return coreYaml().parse(split.yamlText, FRONTMATTER_OPTIONS) || {}
    } catch (err) {
        throw new Error(`frontmatter: the frontmatter of ${file} is not valid YAML: ${err.message}`, { cause: err })
    }
}
