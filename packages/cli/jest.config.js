/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  // Transpile-only: `npm run build` already type-checks the tree; per-file
  // checking inside jest would repeat it on every run.
  transform: { '^.+\\.tsx?$': ['ts-jest', { isolatedModules: true }] },
  roots: ['<rootDir>/src', '<rootDir>/test'],
  // The xcode command file src/commands/xcode/test.ts would match jest's
  // default pattern; real tests all use the .test.ts suffix.
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@limrun/api$': '<rootDir>/../api/dist/index.js',
    '^@limrun/api/(.*)$': '<rootDir>/../api/dist/$1.js',
  },
};
