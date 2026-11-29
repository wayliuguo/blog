module.exports = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    roots: ['<rootDir>/test'],
    testRegex: '.*\\.(e2e-)?spec\\.ts$',
    transform: {
        '^.+\\.tsx?$': [
            'ts-jest',
            {
                tsconfig: {
                    experimentalDecorators: true,
                    emitDecoratorMetadata: true,
                    esModuleInterop: true,
                    target: 'ES2021',
                    module: 'commonjs',
                    strictPropertyInitialization: false,
                    skipLibCheck: true
                }
            }
        ]
    },
    testTimeout: 30000
}
