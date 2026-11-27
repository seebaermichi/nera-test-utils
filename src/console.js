import { vi } from 'vitest'

const METHODS = ['log', 'info', 'warn', 'error', 'debug']

/**
 * Silence a `console` method and collect what is written to it.
 *
 * The spy is a `vi.spyOn`, so the preset's `restoreMocks` puts the real
 * method back after each test. Each call's arguments are joined with a space,
 * as the copies in the fleet do (`console.warn('⚠️ x:', message)` becomes
 * `'⚠️ x: <message>'`).
 *
 * @param {'log' | 'info' | 'warn' | 'error' | 'debug'} method the console method to capture
 * @returns {() => string[]} returns the lines written so far
 */
export function captureConsole(method) {
    if (!METHODS.includes(method)) {
        throw new TypeError(
            `captureConsole(method) expects one of ${METHODS.map((name) => `'${name}'`).join(', ')}, got ${JSON.stringify(method)}.`,
        )
    }
    const spy = vi.spyOn(console, method).mockImplementation(() => {})
    return () => spy.mock.calls.map((call) => call.join(' '))
}
