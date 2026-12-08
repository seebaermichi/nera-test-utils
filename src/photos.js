// Entry point `@nera-static/test-utils/photos`: downscaled, metadata-free
// copies of sample photographs, for the starters and themes that ship or
// commit pictures. Needs `sharp`, an optional peer dependency, which only this
// entry point loads, on its first call.
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { isPlainObject } from '@nera-static/plugin-utils/values'

// What counts as a JPEG in the source and the target folder.
const JPEG = /\.jpe?g$/i

/**
 * The `sharp` module the consumer installed.
 *
 * `sharp` is an optional peer dependency, so npm installs it next to this
 * package in the consumer's tree; resolving it from this file (`from`, by
 * default) finds that copy. Nothing loads it at module load, so a repo that
 * never downscales a photo does not need it.
 *
 * @param {string | URL} [from] where to resolve `sharp` from
 * @returns {Function} the `sharp` factory
 */
export function loadSharp(from = import.meta.url) {
    const require = createRequire(from)
    let entry
    try {
        entry = require.resolve('sharp')
    } catch (err) {
        if (err.code !== 'MODULE_NOT_FOUND') throw err
        throw new Error(
            'downscalePhotos needs sharp, which is not installed. ' +
                'Add it as a devDependency: npm install --save-dev sharp',
            { cause: err },
        )
    }
    return require(entry)
}

let sharp

// Resolved on the first call, so importing the entry point never needs sharp.
const loadedSharp = () => (sharp ??= loadSharp())

// The error for an option `name` whose `value` is not what `expected` says.
const optionError = (name, expected, value) =>
    new TypeError(`downscalePhotos: ${name} must be ${expected}, got ${JSON.stringify(value)}.`)

function checkOptions(options) {
    if (!isPlainObject(options)) {
        throw new TypeError(
            `downscalePhotos(options) expects { source, target, longEdge?, quality? }, got ${typeof options}.`,
        )
    }
    const { source, target, longEdge = 2400, quality = 82 } = options
    for (const [name, value] of Object.entries({ source, target })) {
        if (typeof value !== 'string' || !path.isAbsolute(value)) throw optionError(name, 'an absolute path', value)
    }
    if (!Number.isInteger(longEdge) || longEdge < 1) throw optionError('longEdge', 'a positive integer', longEdge)
    if (!Number.isInteger(quality) || quality < 1 || quality > 100) {
        throw optionError('quality', 'an integer from 1 to 100', quality)
    }
    if (!fs.existsSync(source)) throw new Error(`downscalePhotos: no originals found at ${source}`)
    return { source, target, longEdge, quality }
}

/**
 * Writes a downscaled, metadata-free copy of every JPEG in `source` into
 * `target` under the same name, removes the JPEGs in `target` that have no
 * original, and keeps every other file there (a `CREDITS.md`, say).
 *
 * Each copy is rotated by its EXIF orientation, fitted inside
 * `longEdge` × `longEdge` (never enlarged) and written as a mozjpeg JPEG
 * without EXIF, GPS or ICC metadata. Deterministic: the same originals give
 * the same bytes.
 *
 * @param {{ source: string, target: string, longEdge?: number, quality?: number }} options
 *        absolute folders of the originals and the copies (`target` is created
 *        if missing), the long edge in pixels (2400) and the JPEG quality (82)
 * @returns {Promise<Array<{ file: string, width: number, height: number, size: number }>>}
 *          one entry per copy, sorted by file name; `size` in bytes
 */
export async function downscalePhotos(options) {
    const { source, target, longEdge, quality } = checkOptions(options)
    const originals = fs.readdirSync(source).filter((file) => JPEG.test(file)).sort()
    const resize = loadedSharp()

    fs.mkdirSync(target, { recursive: true })
    for (const file of fs.readdirSync(target)) {
        if (JPEG.test(file) && !originals.includes(file)) fs.rmSync(path.join(target, file))
    }

    const written = []
    for (const file of originals) {
        // sharp writes no metadata unless asked to; rotate() first bakes the
        // EXIF orientation into the pixels, which would otherwise be lost.
        const { data, info } = await resize(path.join(source, file))
            .rotate()
            .resize({ width: longEdge, height: longEdge, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality, mozjpeg: true })
            .toBuffer({ resolveWithObject: true })
        fs.writeFileSync(path.join(target, file), data)
        written.push({ file, width: info.width, height: info.height, size: data.length })
    }
    return written
}
