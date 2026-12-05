import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isRelative, listFiles, tempDir, writeFiles } from '../src/files.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const VITEST = path.join(ROOT, 'node_modules', 'vitest', 'vitest.mjs')
const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'temp-dir')

// The child vitest must not believe it runs inside this one.
const childEnv = (extra) =>
    Object.fromEntries([
        ...Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && key !== 'NODE_OPTIONS'),
        ...Object.entries(extra),
    ])

describe('tempDir', () => {
    it('creates a fresh, realpath\'d dir under the tmpdir with the prefix', () => {
        const dir = tempDir('nera-files-')
        const other = tempDir('nera-files-')

        expect(fs.statSync(dir).isDirectory()).toBe(true)
        expect(dir).toBe(fs.realpathSync(dir))
        expect(path.dirname(dir)).toBe(fs.realpathSync(os.tmpdir()))
        expect(path.basename(dir)).toMatch(/^nera-files-/)
        expect(other).not.toBe(dir)
    })

    it('uses a default prefix', () => {
        expect(path.basename(tempDir())).toMatch(/^nera-test-/)
    })

    it('rejects a prefix that is empty, not a string or a path', () => {
        expect(() => tempDir('')).toThrow(/non-empty name without path separators, got ""/)
        expect(() => tempDir(42)).toThrow(/got 42/)
        expect(() => tempDir('../escape-')).toThrow(/without path separators.*os\.tmpdir/)
    })

    it('removes its dirs after each test file, not after each test', () => {
        const log = path.join(tempDir('nera-files-log-'), 'dirs.log')
        fs.writeFileSync(log, '')

        const result = spawnSync(process.execPath, [VITEST, 'run', '--root', FIXTURE], {
            cwd: FIXTURE,
            encoding: 'utf-8',
            env: childEnv({ NERA_FIXTURE_LOG: log, NO_COLOR: '1' }),
        })

        expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0)
        expect(result.stdout).toMatch(/Tests\s+4 passed/)
        const dirs = fs.readFileSync(log, 'utf-8').trim().split('\n').map((line) => line.split(' '))
        expect(dirs.map(([file]) => file).sort()).toEqual(['first', 'second'])
        for (const [file, dir] of dirs) {
            expect(path.basename(dir), file).toMatch(new RegExp(`^nera-fixture-${file}-`))
            expect(fs.existsSync(dir), `${file}: ${dir} is left behind`).toBe(false)
        }
    }, 30000)

    it('is declared a side effect, so no bundler drops the afterAll registration', () => {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'))

        expect(pkg.sideEffects).toEqual(['./src/files.js'])
    })
})

describe('writeFiles', () => {
    it('writes strings and buffers, creating parent dirs, and returns the root', () => {
        const root = tempDir('nera-files-')

        const returned = writeFiles(root, {
            'config/app.yaml': 'name: Test\n',
            'assets/img/dot.bin': Buffer.from([1, 2, 3]),
        })

        expect(returned).toBe(root)
        expect(fs.readFileSync(path.join(root, 'config/app.yaml'), 'utf-8')).toBe('name: Test\n')
        expect([...fs.readFileSync(path.join(root, 'assets/img/dot.bin'))]).toEqual([1, 2, 3])
    })

    it('overwrites a file and removes files and dirs given as null', () => {
        const root = tempDir('nera-files-')
        writeFiles(root, { 'a.txt': 'one', 'pages/de/index.md': '# Hallo', 'pages/index.md': '# Hi' })

        writeFiles(root, { 'a.txt': 'two', 'pages/de': null, 'gone.txt': null })

        expect(fs.readFileSync(path.join(root, 'a.txt'), 'utf-8')).toBe('two')
        expect(fs.existsSync(path.join(root, 'pages/de'))).toBe(false)
        expect(fs.existsSync(path.join(root, 'pages/index.md'))).toBe(true)
    })

    it('refuses a path outside the root, so null cannot remove anything else', () => {
        const root = tempDir('nera-files-')
        const sibling = tempDir('nera-files-')

        expect(() => writeFiles(root, { [`../${path.basename(sibling)}`]: null }))
            .toThrow(/points outside .* without "\.\."/)
        expect(() => writeFiles(root, { '.': null })).toThrow(/points outside/)
        expect(() => writeFiles(root, { [path.join(sibling, 'x.txt')]: 'x' })).toThrow(/points outside/)
        expect(fs.existsSync(sibling)).toBe(true)
        expect(fs.readdirSync(sibling)).toEqual([])
    })

    it('writes a name that starts with two dots, which is no `..` segment', () => {
        const root = tempDir('nera-files-')

        writeFiles(root, { '..cache/a.js': 'a', 'b/..c': 'c' })

        expect(fs.readFileSync(path.join(root, '..cache/a.js'), 'utf-8')).toBe('a')
        expect(fs.readFileSync(path.join(root, 'b/..c'), 'utf-8')).toBe('c')
        expect(() => writeFiles(root, { '../x': 'x' })).toThrow(/points outside/)
        expect(() => writeFiles(root, { 'b/../../x': 'x' })).toThrow(/points outside/)
    })

    it('rejects a relative root, a non-object map and other content types', () => {
        const root = tempDir('nera-files-')

        expect(() => writeFiles('site', {})).toThrow(/absolute root dir, got "site"/)
        expect(() => writeFiles(root, null)).toThrow(/expects an object/)
        expect(() => writeFiles(root, [['a', 'b']])).toThrow(/expects an object/)
        expect(() => writeFiles(root, new Map([['a.txt', 'a']]))).toThrow(/expects an object/)
        expect(() => writeFiles(root, { 'a.json': { a: 1 } })).toThrow(/content of "a\.json" is object.*string, a Buffer, or null/)
    })
})

describe('listFiles', () => {
    it('lists every file recursively, sorted, with / separators', () => {
        const root = writeFiles(tempDir('nera-files-'), {
            'index.html': '',
            'de/index.html': '',
            'css/main.css': '',
            'de/blog/post.html': '',
        })
        fs.mkdirSync(path.join(root, 'empty'))

        expect(listFiles(root)).toEqual(['css/main.css', 'de/blog/post.html', 'de/index.html', 'index.html'])
    })

    it('keeps only the given extensions', () => {
        const root = writeFiles(tempDir('nera-files-'), { 'a.html': '', 'b/c.html': '', 'd.css': '', 'e.htm': '' })

        expect(listFiles(root, ['.html'])).toEqual(['a.html', 'b/c.html'])
        expect(listFiles(root, ['.css', '.htm'])).toEqual(['d.css', 'e.htm'])
        expect(listFiles(root, [])).toEqual([])
    })

    it('rejects extensions that are not an array of dotted names', () => {
        const root = tempDir('nera-files-')

        expect(() => listFiles(root, '.html')).toThrow(/array like \['\.html', '\.css'\], got "\.html"/)
        expect(() => listFiles(root, ['html'])).toThrow(/got \["html"\]/)
    })
})

describe('isRelative', () => {
    it('accepts a path below a root', () => {
        for (const value of ['views/a.pug', 'a.css', 'assets/css/theme.css']) expect(isRelative(value), value).toBe(true)
    })

    it('refuses an empty, absolute, parent or non-string path', () => {
        for (const value of ['', '/abs/a.pug', '../a.pug', 'a/../../b', 'a\\..\\b', null, 1]) expect(isRelative(value), String(value)).toBe(false)
    })

    it('is not exported from the entry point', async () => {
        expect(await import('../src/index.js')).not.toHaveProperty('isRelative')
    })
})
