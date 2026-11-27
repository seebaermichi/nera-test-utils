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
    if (test === null || typeof test !== 'object' || Array.isArray(test)) {
        throw new TypeError(
            `neraConfig(test) expects a plain object of vitest "test" options, got ${Array.isArray(test) ? 'an array' : typeof test === 'object' ? 'null' : typeof test}. Pass e.g. neraConfig({ testTimeout: 30000 }) or call neraConfig() with no argument.`,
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
