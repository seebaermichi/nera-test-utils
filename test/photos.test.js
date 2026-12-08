import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import sharp from 'sharp'
import { tempDir, writeFiles } from '../src/files.js'
import { downscalePhotos, loadSharp } from '../src/photos.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'src')
const INSTALL = 'downscalePhotos needs sharp, which is not installed. Add it as a devDependency: npm install --save-dev sharp'

// A JPEG of `width` × `height` with an EXIF copyright, the given EXIF
// orientation and an ICC profile, as a camera or a stock site delivers it.
const photo = ({ width, height, orientation = 1 }) =>
    sharp({ create: { width, height, channels: 3, background: '#7a5c3e' } })
        .jpeg()
        .withMetadata({ orientation, exif: { IFD0: { Copyright: 'Sample photographer' } } })
        .withIccProfile('srgb')
        .toBuffer()

describe('downscalePhotos', () => {
    it('fits each JPEG inside the long edge, upright and without metadata', async () => {
        const source = writeFiles(tempDir('nera-photos-src-'), {
            // orientation 6: stored landscape, shown portrait
            'portrait.jpg': await photo({ width: 3000, height: 1500, orientation: 6 }),
            'wide.jpg': await photo({ width: 3000, height: 1500 }),
        })
        const target = path.join(tempDir('nera-photos-'), 'images')

        const written = await downscalePhotos({ source, target, longEdge: 1200 })

        expect(written.map(({ file, width, height }) => [file, width, height])).toEqual([
            ['portrait.jpg', 600, 1200],
            ['wide.jpg', 1200, 600],
        ])
        for (const { file, size } of written) {
            const copy = fs.readFileSync(path.join(target, file))
            const meta = await sharp(copy).metadata()
            expect(copy.length).toBe(size)
            expect(meta.format).toBe('jpeg')
            expect(meta.exif).toBeUndefined()
            expect(meta.icc).toBeUndefined()
            expect(meta.orientation).toBeUndefined()
        }
    })

    it('defaults to a 2400 px long edge and never enlarges', async () => {
        const source = writeFiles(tempDir('nera-photos-src-'), {
            'big.jpg': await photo({ width: 3600, height: 2400 }),
            'small.jpeg': await photo({ width: 800, height: 600 }),
        })
        const target = tempDir('nera-photos-')

        const written = await downscalePhotos({ source, target })

        expect(written.map(({ file, width, height }) => [file, width, height])).toEqual([
            ['big.jpg', 2400, 1600],
            ['small.jpeg', 800, 600],
        ])
    })

    it('writes the same bytes on every run', async () => {
        const source = writeFiles(tempDir('nera-photos-src-'), { 'a.jpg': await photo({ width: 900, height: 600 }) })
        const target = tempDir('nera-photos-')

        await downscalePhotos({ source, target, longEdge: 300, quality: 70 })
        const first = fs.readFileSync(path.join(target, 'a.jpg'))
        await downscalePhotos({ source, target, longEdge: 300, quality: 70 })

        expect(fs.readFileSync(path.join(target, 'a.jpg')).equals(first)).toBe(true)
    })

    it('removes stale JPEGs and keeps every other file', async () => {
        const source = writeFiles(tempDir('nera-photos-src-'), {
            'kept.jpg': await photo({ width: 400, height: 300 }),
            'notes.txt': 'not a photo',
        })
        const target = writeFiles(tempDir('nera-photos-'), {
            'CREDITS.md': '# Picture credits\n',
            'stale.jpg': 'old',
            'STALE.JPEG': 'old',
            'logo.svg': '<svg/>',
        })

        await downscalePhotos({ source, target })

        expect(fs.readdirSync(target).sort()).toEqual(['CREDITS.md', 'kept.jpg', 'logo.svg'])
        expect(fs.readFileSync(path.join(target, 'CREDITS.md'), 'utf-8')).toBe('# Picture credits\n')
    })

    it('names a missing source folder', async () => {
        const source = path.join(tempDir('nera-photos-'), 'missing')

        await expect(downscalePhotos({ source, target: tempDir('nera-photos-') }))
            .rejects.toThrow(`downscalePhotos: no originals found at ${source}`)
    })

    it.each([
        [undefined, /expects \{ source, target, longEdge\?, quality\? \}, got undefined/],
        [{ source: 'images', target: '/tmp/x' }, /source must be an absolute path, got "images"/],
        [{ source: '/tmp/x' }, /target must be an absolute path, got undefined/],
        [{ source: '/tmp/x', target: '/tmp/y', longEdge: 0 }, /longEdge must be a positive integer, got 0/],
        [{ source: '/tmp/x', target: '/tmp/y', longEdge: '2400' }, /longEdge must be a positive integer, got "2400"/],
        [{ source: '/tmp/x', target: '/tmp/y', quality: 101 }, /quality must be an integer from 1 to 100, got 101/],
    ])('rejects %j', async (options, message) => {
        await expect(downscalePhotos(options)).rejects.toThrow(message)
    })
})

describe('loadSharp', () => {
    it('is the sharp installed beside the package', () => {
        // sharp ships CommonJS and ESM builds; loadSharp takes the CommonJS one
        expect(loadSharp()).toBe(createRequire(import.meta.url)('sharp'))
    })

    it('says to install sharp when it cannot be found', () => {
        const nowhere = path.join(tempDir('nera-photos-'), 'index.js')

        expect(() => loadSharp(nowhere)).toThrow(INSTALL)
    })
})

describe('without sharp installed', () => {
    const run = (code, cwd) => spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd, encoding: 'utf-8' })

    it('loads every entry point, ./photos included', () => {
        // Any import or require of sharp while loading fails, as in a repo without it.
        const hide = `import { registerHooks } from 'node:module'
registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'sharp') throw Object.assign(new Error('no sharp'), { code: 'MODULE_NOT_FOUND' })
    return next(specifier, context)
} })
`
        const entries = ['index.js', 'theme/index.js', 'vitest.js', 'photos.js']
            .map((file) => `await import(${JSON.stringify(path.join(SRC, file))})`)
            .join('\n')

        const result = run(`${hide}${entries}\nconsole.log('loaded')`)

        expect(result.stderr).toBe('')
        expect(result.stdout.trim()).toBe('loaded')
    })

    it('rejects downscalePhotos with the install command, not a stack trace from sharp', () => {
        // A package of photos.js and its one dependency, with no sharp anywhere above it.
        const pkg = writeFiles(tempDir('nera-photos-pkg-'), {
            'package.json': '{ "type": "module" }',
            'src/photos.js': fs.readFileSync(path.join(SRC, 'photos.js')),
        })
        fs.mkdirSync(path.join(pkg, 'node_modules', '@nera-static'), { recursive: true })
        fs.symlinkSync(path.join(ROOT, 'node_modules', '@nera-static', 'plugin-utils'), path.join(pkg, 'node_modules', '@nera-static', 'plugin-utils'))
        const source = tempDir('nera-photos-')

        const result = run(`const { downscalePhotos } = await import('./src/photos.js')
try {
    await downscalePhotos({ source: ${JSON.stringify(source)}, target: ${JSON.stringify(source)} })
} catch (err) { console.log(err.message) }`, pkg)

        expect(result.stderr).toBe('')
        expect(result.stdout.trim()).toBe(INSTALL)
    })
})
