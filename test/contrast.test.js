import { describe, expect, it } from 'vitest'
import { contrast, luminance } from '../src/contrast.js'

describe('luminance', () => {
    it('is 0 for black and 1 for white', () => {
        expect(luminance('#000000')).toBe(0)
        expect(luminance('#ffffff')).toBe(1)
    })

    it('matches the WCAG 2.2 definition with the 0.04045 threshold', () => {
        // #0a0a0a: 10/255 = 0.0392 lies below the threshold, linear part.
        expect(luminance('#0a0a0a')).toBeCloseTo(10 / 255 / 12.92, 12)
        // #777777: 119/255 lies above it, power part.
        expect(luminance('#777777')).toBeCloseTo(((119 / 255 + 0.055) / 1.055) ** 2.4, 12)
        // Weighted channels: pure red, green, blue.
        expect(luminance('#ff0000')).toBeCloseTo(0.2126, 12)
        expect(luminance('#00FF00')).toBeCloseTo(0.7152, 12)
        expect(luminance('#0000ff')).toBeCloseTo(0.0722, 12)
    })

    it('agrees with the plugins\' 0.03928 threshold on every 8-bit channel value', () => {
        const old = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        for (let n = 0; n < 256; n++) {
            const hex = `#${n.toString(16).padStart(2, '0').repeat(3)}`
            expect(luminance(hex), hex).toBeCloseTo(old(n / 255), 15)
        }
    })

    it('refuses anything but #rrggbb', () => {
        for (const value of ['#fff', 'white', 'ffffff', '#fffffff', '#gggggg', 42]) {
            expect(() => luminance(value), String(value)).toThrow(
                `luminance(hex) expects a #rrggbb colour, got ${JSON.stringify(value)}.`,
            )
        }
    })
})

describe('contrast', () => {
    it('is 21 for black on white and 1 for a colour on itself, in either order', () => {
        expect(contrast('#000000', '#ffffff')).toBe(21)
        expect(contrast('#ffffff', '#000000')).toBe(21)
        expect(contrast('#336699', '#336699')).toBe(1)
    })

    it('gives the known ratio of #767676 on white, the lightest grey to reach 4.5', () => {
        expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
        expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5)
    })
})
