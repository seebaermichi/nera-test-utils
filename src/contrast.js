// WCAG 2.2 relative luminance and contrast ratio, as the themes compute them:
// the current sRGB threshold 0.04045 (the plugins' copies used the older
// 0.03928; no #rrggbb value lies between the two, so no verdict changes).

const HEX = /^#([0-9a-f]{6})$/i

/**
 * The relative luminance of a `#rrggbb` colour (WCAG 2.2).
 *
 * @param {string} hex e.g. `'#1a1a1a'`, either case
 * @returns {number} 0 (black) to 1 (white)
 */
export function luminance(hex) {
    const match = typeof hex === 'string' ? HEX.exec(hex) : null
    if (!match) {
        throw new TypeError(
            `luminance(hex) expects a #rrggbb colour, got ${JSON.stringify(hex)}. ` +
                'Write short forms and names out, e.g. \'#ffffff\'.',
        )
    }
    const [r, g, b] = [0, 2, 4]
        .map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * The contrast ratio of two `#rrggbb` colours, in either order (WCAG 2.2).
 *
 * @param {string} a
 * @param {string} b
 * @returns {number} 1 to 21; text needs 4.5 (AA), large text 3
 */
export function contrast(a, b) {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (light + 0.05) / (dark + 0.05)
}
