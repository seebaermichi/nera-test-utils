import fs from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import { tempDir } from '@nera-static/test-utils'

// Created in `beforeAll`, read by both tests: the dir must outlive a test.
let dir

beforeAll(() => {
    dir = tempDir('nera-fixture-second-')
    fs.appendFileSync(process.env.NERA_FIXTURE_LOG, `second ${dir}\n`)
})

it('keeps the dir during the first test', () => {
    expect(fs.existsSync(dir)).toBe(true)
})

it('keeps the dir during a later test', () => {
    expect(fs.existsSync(dir)).toBe(true)
})
