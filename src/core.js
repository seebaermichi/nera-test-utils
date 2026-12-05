import { createRequire } from 'node:module'

/**
 * The entry file of the `@nera-static/core` the consumer installed.
 *
 * Core is an optional peer dependency, which npm installs next to this
 * package in the consumer's tree, so resolving it from this package's own
 * location (`from`, by default) finds the consumer's core, not a copy of
 * ours. Nothing here imports core at module load: only the helpers that need
 * it call this, so a repo that never builds a site does not need core.
 *
 * @param {string} helpers the helpers that need core, named in the error
 * @param {string | URL} [from] where to resolve `@nera-static/core` from
 * @returns {string} absolute path of core's entry file
 */
export function resolveCore(helpers, from = import.meta.url) {
    try {
        return createRequire(from).resolve('@nera-static/core')
    } catch (err) {
        if (err.code !== 'MODULE_NOT_FOUND') throw err
        throw new Error(
            `${helpers} @nera-static/core, which is not installed. ` +
                'Add it as a devDependency: npm install --save-dev @nera-static/core',
            { cause: err },
        )
    }
}
