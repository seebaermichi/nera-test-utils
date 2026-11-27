// Run by test/files.test.js in a child vitest: proves that `tempDir` removes
// its dirs after each test file. The package is loaded the way a consumer
// loads it, as an external dependency through Node's own loader.
export default {
    test: {
        include: ['*.fixture.js'],
        environment: 'node',
        server: { deps: { external: [/\/src\/files\.js$/] } },
    },
}
