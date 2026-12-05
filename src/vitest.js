import { isPlainObject } from '@nera-static/plugin-utils/values'
import { defineConfig } from 'vitest/config'

/**
 * The canonical `test` block every Nera repo uses (`3-tests.md` §4.2).
 * Frozen so a caller cannot change the preset for every later config.
 */
export const CANONICAL_TEST = Object.freeze({
    include: Object.freeze(['test/**/*.test.js']),
    environment: 'node',
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
})

// What a value that is not a plain object is, for the error message.
function kindOf(value) {
    if (value === null) return 'null'
    if (Array.isArray(value)) return 'an array'
    if (typeof value === 'object') return `a ${value.constructor?.name ?? 'object'} instance`
    return typeof value
}

/**
 * Build a repo's vitest config from the canonical `test` block.
 *
 * Keys in `test` are merged over the canonical ones (shallow: a key you pass
 * replaces the canonical value, e.g. your own `include` array). Only add what
 * the repo really needs (`testTimeout`, `hookTimeout`, `globalSetup`,
 * `isolate`) and say why in a comment next to it.
 *
 * @param {object} [test] vitest `test` options to add or override
 * @returns {import('vitest/config').UserConfig}
 */
export function neraConfig(test = {}) {
    if (!isPlainObject(test)) {
        throw new TypeError(
            `neraConfig(test) expects a plain object of vitest "test" options, got ${kindOf(test)}. ` +
                'Pass e.g. neraConfig({ testTimeout: 30000 }) or call neraConfig() with no argument.',
        )
    }

    return defineConfig({
        test: {
            ...CANONICAL_TEST,
            include: [...CANONICAL_TEST.include],
            ...test,
        },
    })
}
