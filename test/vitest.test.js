import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { CANONICAL_TEST, neraConfig } from '../src/vitest.js'

const ROOT = path.resolve(import.meta.dirname, '..')

const CANONICAL = {
    include: ['test/**/*.test.js'],
    environment: 'node',
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
}

describe('neraConfig', () => {
    it('returns the canonical test block when called without options', () => {
        expect(neraConfig()).toEqual({ test: CANONICAL })
    })

    it('adds keys the caller passes', () => {
        const config = neraConfig({ testTimeout: 30000, globalSetup: ['test/global-setup.js'] })

        expect(config.test).toEqual({
            ...CANONICAL,
            testTimeout: 30000,
            globalSetup: ['test/global-setup.js'],
        })
    })

    it('lets a caller key replace a canonical one', () => {
        const config = neraConfig({ include: ['spec/**/*.test.js'], restoreMocks: false })

        expect(config.test.include).toEqual(['spec/**/*.test.js'])
        expect(config.test.restoreMocks).toBe(false)
        expect(config.test.environment).toBe('node')
    })

    it('returns a fresh include array that does not alias the preset', () => {
        const config = neraConfig()
        config.test.include.push('extra/**/*.test.js')

        expect(neraConfig().test.include).toEqual(['test/**/*.test.js'])
        expect(Object.isFrozen(CANONICAL_TEST)).toBe(true)
    })

    it('rejects options that are not a plain object, saying what to pass', () => {
        expect(() => neraConfig(null)).toThrow(/expects a plain object.*got null/)
        expect(() => neraConfig(['x'])).toThrow(/got an array/)
        expect(() => neraConfig('x')).toThrow(/got string.*neraConfig\(\{ testTimeout/)
        expect(() => neraConfig(new Map())).toThrow(/got a Map instance/)
    })

    it('is what this repo uses as its own config', async () => {
        const { default: config } = await import('../vitest.config.js')

        expect(config).toEqual(neraConfig())
    })
})

describe('package exports', () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

    it('resolves every subpath through the package name', async () => {
        const vitestEntry = await import('@nera-static/test-utils/vitest')
        await import('@nera-static/test-utils')
        await import('@nera-static/test-utils/theme')
        await import('@nera-static/test-utils/photos')
        await import('@nera-static/test-utils/cms')

        expect(vitestEntry.neraConfig).toBe(neraConfig)
        expect(Object.keys(pkg.exports).sort())
            .toEqual(['.', './cms', './package.json', './photos', './theme', './vitest'])
    })

    it('ships every exported module through files', () => {
        for (const target of Object.values(pkg.exports)) {
            if (target === './package.json') continue
            expect(pkg.files.some((entry) => target.startsWith(`./${entry}/`)), target).toBe(true)
        }
    })

    it('declares vitest as a required peer and core, nera and sharp as optional ones', () => {
        expect(Object.keys(pkg.peerDependencies).sort())
            .toEqual(['@nera-static/core', '@nera-static/nera', 'sharp', 'vitest'])
        expect(pkg.peerDependenciesMeta).toEqual({
            '@nera-static/core': { optional: true },
            '@nera-static/nera': { optional: true },
            sharp: { optional: true },
        })
    })
})
