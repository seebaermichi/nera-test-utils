import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { STRICT_VALIDATE, expectCleanBuild, nera, scaffoldStarter } from '../src/cli.js'
import { listFiles, tempDir, writeFiles } from '../src/files.js'
import { parseYaml } from '../src/yaml.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const TIMEOUT = 60000

// A stand-in CLI that reports what it was started with and exits with the
// code given as its first argument.
const FAKE_CLI = [
    'console.log(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), NO_COLOR: process.env.NO_COLOR, FORCE_COLOR: process.env.FORCE_COLOR }))',
    'console.error(\'to stderr\')',
    'process.exit(Number(process.argv[2]) || 0)',
    '',
].join('\n')

// A dir with the fake CLI installed as @nera-static/nera, its bin given as
// `bin` (an object, as the real package has it, or a string).
function fakeRoot(bin = { nera: 'bin/nera.js' }) {
    return writeFiles(tempDir('nera-cli-'), {
        'node_modules/@nera-static/nera/package.json': JSON.stringify({ name: '@nera-static/nera', bin }),
        'node_modules/@nera-static/nera/bin/nera.js': FAKE_CLI,
    })
}

// The smallest starter repo: a nera.starter field, one page, and this
// package's node_modules (core, nera, validate) as its own.
function starterRepo() {
    const repo = writeFiles(tempDir('nera-cli-starter-'), {
        'package.json': JSON.stringify({ name: 'starter-probe', version: '1.0.0', type: 'module', nera: { starter: { label: 'Probe', description: 'A test starter' } } }),
        'pages/index.md': '---\ntitle: Hello\nlayout: pages/default.pug\n---\n\n# Hello\n',
        'README.md': '# starter-probe\n',
    })
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(repo, 'node_modules'), 'dir')
    return repo
}

describe('nera', () => {
    it('runs the CLI in cwd with the args, without colours, and returns code, stdout and stderr', async () => {
        const root = fakeRoot()

        const { code, stdout, stderr } = await nera(root, ['0', 'build', '--check'])

        expect(code).toBe(0)
        expect(JSON.parse(stdout)).toEqual({ args: ['0', 'build', '--check'], cwd: root, NO_COLOR: '1', FORCE_COLOR: '0' })
        expect(stderr).toBe('to stderr\n')
    })

    it('resolves with a non-zero exit code instead of rejecting', async () => {
        expect((await nera(fakeRoot(), ['3'])).code).toBe(3)
    })

    it('finds the CLI from cwd upwards, as Node resolves a package', async () => {
        const root = fakeRoot()
        const site = writeFiles(root, { 'test/site/.keep': '' })

        const { stdout } = await nera(path.join(site, 'test/site'), ['0'])

        expect(JSON.parse(stdout).cwd).toBe(path.join(root, 'test/site'))
    })

    it('runs the CLI of root, not of cwd, when root is given', async () => {
        const root = fakeRoot()
        const elsewhere = tempDir('nera-cli-')

        const { code, stdout } = await nera(elsewhere, ['0', 'new', 'x'], { root })

        expect(code).toBe(0)
        expect(JSON.parse(stdout)).toMatchObject({ args: ['0', 'new', 'x'], cwd: elsewhere })
    })

    it('reads a bin given as a string', async () => {
        expect((await nera(fakeRoot('bin/nera.js'), ['0'])).code).toBe(0)
    })

    it('runs root\'s own bin when root is the @nera-static/nera repo itself', async () => {
        const repo = writeFiles(tempDir('nera-cli-self-'), {
            'package.json': JSON.stringify({ name: '@nera-static/nera', bin: { nera: 'bin/nera.js' } }),
            'bin/nera.js': FAKE_CLI,
        })
        const site = tempDir('nera-cli-')

        const { code, stdout } = await nera(site, ['0', 'build'], { root: repo })

        expect(code).toBe(0)
        expect(JSON.parse(stdout)).toMatchObject({ args: ['0', 'build'], cwd: site })
    })

    it('runs the installed CLI, not root\'s own bin, when root is another package', async () => {
        const root = writeFiles(fakeRoot(), {
            'package.json': JSON.stringify({ name: 'starter-probe', bin: { nera: 'bin/nera.js' } }),
            'bin/nera.js': 'process.exit(9)\n',
        })

        expect((await nera(root, ['0'])).code).toBe(0)
    })

    it('says how to name the bin when the CLI repo itself names none', async () => {
        const repo = writeFiles(tempDir('nera-cli-self-'), { 'package.json': JSON.stringify({ name: '@nera-static/nera' }) })

        await expect(nera(repo, ['0'])).rejects.toThrow(/names no "nera" bin\. Add it to the package's bin field/)
    })

    it('says how to install the CLI when root has none', async () => {
        const dir = tempDir('nera-cli-')

        await expect(nera(dir, ['build'])).rejects.toThrow(
            `nera() runs the @nera-static/nera installed for ${dir}, and there is none. ` +
                'Add it as a devDependency there (npm install --save-dev @nera-static/nera), ' +
                'or pass the repo root that has it: nera(cwd, args, { root: repoRoot }).',
        )
    })

    it('says so when the installed package names no nera bin', async () => {
        await expect(nera(fakeRoot({ other: 'x.js' }), ['0'])).rejects.toThrow(/names no "nera" bin\. Reinstall it/)
    })

    it('refuses a cwd, args or root it cannot use', async () => {
        const dir = tempDir('nera-cli-')

        await expect(nera('site', ['build'])).rejects.toThrow(/expects cwd as the absolute path of an existing dir, got "site"/)
        await expect(nera(dir, 'build')).rejects.toThrow(/expects args as an array of strings.*got "build"/)
        await expect(nera(dir, ['build'], { root: '/does/not/exist' })).rejects.toThrow(/expects root as the absolute path.*import\.meta\.dirname/)
    })

    it('runs the real installed CLI', async () => {
        const { code, stdout } = await nera(tempDir('nera-cli-'), ['check', '--json'], { root: ROOT })

        // No public/ to check: the CLI's own exit code and JSON error.
        expect(code).toBe(1)
        expect(JSON.parse(stdout)).toMatchObject({ ok: false, results: [] })
    }, TIMEOUT)
})

describe('STRICT_VALIDATE', () => {
    it('turns every output rule of the installed validator on at error and names the English legal pages', async () => {
        // Not a public export of @nera-static/validate: read from its file, so
        // a new rule in a validate release fails here until it is listed.
        const rulesFile = path.join(ROOT, 'node_modules/@nera-static/validate/src/output-rules.js')
        const { OUTPUT_RULES } = await import(pathToFileURL(rulesFile).href)
        const { rules, legal } = parseYaml(STRICT_VALIDATE)

        expect(Object.keys(rules).sort()).toEqual(OUTPUT_RULES.map((rule) => rule.id).sort())
        expect(new Set(Object.values(rules))).toEqual(new Set(['error']))
        expect(legal).toEqual({ imprint: { en: '/imprint.html' }, privacy: { en: '/privacy.html' } })
    })
})

describe('scaffoldStarter and expectCleanBuild', () => {
    it('scaffolds the starter offline into a temp dir, with the repo\'s node_modules linked', async () => {
        const repo = starterRepo()

        const site = await scaffoldStarter(repo, 'site', ['--name', 'Brot & Zeit', '--lang', 'de'])

        expect(path.basename(site)).toBe('site')
        expect(path.basename(path.dirname(site))).toMatch(/^nera-starter-/)
        expect(fs.readlinkSync(path.join(site, 'node_modules'))).toBe(path.join(repo, 'node_modules'))
        expect(fs.readFileSync(path.join(site, 'pages/index.md'), 'utf-8')).toContain('# Hello')
        expect(parseYaml(fs.readFileSync(path.join(site, 'config/app.yaml'), 'utf-8'))).toMatchObject({ name: 'Brot & Zeit', lang: 'de' })
        expect(listFiles(site).filter((file) => file.startsWith('README'))).toEqual([])
    }, TIMEOUT)

    it('passes a site that builds, checks and validates clean, also under STRICT_VALIDATE', async () => {
        const site = await scaffoldStarter(starterRepo(), 'site')
        writeFiles(site, { 'config/validate.yaml': STRICT_VALIDATE })

        await expectCleanBuild(site)
    }, TIMEOUT)

    it('fails a site with a finding, naming the command, the site and the output', async () => {
        const site = await scaffoldStarter(starterRepo(), 'site')
        writeFiles(site, { 'pages/broken.md': '---\ntitle: Broken\nlayout: pages/missing.pug\n---\n' })

        const error = await expectCleanBuild(site).catch((err) => err)

        expect(error).toBeInstanceOf(Error)
        expect(error.message).toContain(`nera build --check in ${site} exited`)
        expect(error.message).toMatch(/--- stdout[\s\S]*--- stderr/)
        expect(error.message).toContain('missing.pug')
    }, TIMEOUT)

    it('fails a build that exits 0 but warns on stderr', async () => {
        const site = await scaffoldStarter(starterRepo(), 'site')
        fs.appendFileSync(path.join(site, 'config/app.yaml'), '\nfolders:\n    plugins: ./plugins\n')
        writeFiles(site, {
            'plugins/noisy/index.js': 'export function getAppData({ app }) {\n    console.warn(\'noisy: deprecated key\')\n    return app\n}\n',
        })

        const error = await expectCleanBuild(site).catch((err) => err)

        expect(error).toBeInstanceOf(Error)
        expect(error.message).toContain(`nera build --check in ${site} exited 0.`)
        expect(error.message).toContain('The output holds a warning or an error mark; fix what it names.')
        expect(error.message).toMatch(/--- stderr\n[\s\S]*noisy: deprecated key/)
    }, TIMEOUT)

    it('says what the starter run printed when nera new fails', async () => {
        const repo = starterRepo()
        writeFiles(repo, { 'package.json': JSON.stringify({ name: 'not-a-starter', version: '1.0.0' }) })

        const error = await scaffoldStarter(repo, 'site').catch((err) => err)

        expect(error.message).toMatch(/scaffoldStarter: nera new site --starter .* exited 1\.\n--- stdout/)
        const dir = error.message.match(/ in (\S+) exited 1\./)[1]
        expect(path.basename(dir)).toMatch(/^nera-starter-/)
        expect(fs.existsSync(dir), dir).toBe(false)
    }, TIMEOUT)

    it('refuses a repo root, name or repo it cannot use', async () => {
        const bare = tempDir('nera-cli-')

        await expect(scaffoldStarter('starter', 'site')).rejects.toThrow(/expects repoRoot as the absolute path of the starter repo, got "starter"/)
        await expect(scaffoldStarter(bare, 'a/b')).rejects.toThrow(/expects name as a folder name without path separators, got "a\/b"/)
        await expect(scaffoldStarter(bare, 'site')).rejects.toThrow(`scaffoldStarter: ${bare} has no node_modules to link into the site. Run npm install there first.`)
    })
})
