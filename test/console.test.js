import { describe, expect, it, vi } from 'vitest'
import { captureConsole } from '../src/console.js'

describe('captureConsole', () => {
    it('silences the method and returns each call joined with a space', () => {
        const lines = captureConsole('warn')

        console.warn('⚠️ Page file not found:', '/site/pages/x.md')
        console.warn('second', 2)

        expect(lines()).toEqual(['⚠️ Page file not found: /site/pages/x.md', 'second 2'])
    })

    it('returns the lines written so far on every call', () => {
        const lines = captureConsole('log')

        expect(lines()).toEqual([])
        console.log('one')
        expect(lines()).toEqual(['one'])
        console.log('two')
        expect(lines()).toEqual(['one', 'two'])
    })

    it('captures only the method it was given', () => {
        const errors = captureConsole('error')
        const infos = captureConsole('info')

        console.error('broken')

        expect(errors()).toEqual(['broken'])
        expect(infos()).toEqual([])
    })

    it('leaves the real method in place for the next test (restoreMocks)', () => {
        expect(vi.isMockFunction(console.warn)).toBe(false)
        expect(vi.isMockFunction(console.log)).toBe(false)
    })

    it('rejects a method console does not have, naming the allowed ones', () => {
        expect(() => captureConsole('warning')).toThrow(/one of 'log', 'info', 'warn', 'error', 'debug', got "warning"/)
        expect(() => captureConsole()).toThrow(/got undefined/)
    })
})
