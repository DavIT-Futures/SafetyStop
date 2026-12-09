/**
 * Unit tests (npm test). Pure logic runs under Node; native and Expo modules
 * are replaced by small fakes in __tests__/helpers (SQLite by node:sqlite).
 */
// Dive times are local wall-clock times; pin the zone so results do not depend on the machine.
process.env.TZ = 'Europe/Warsaw';

module.exports = {
  preset: 'jest-expo',
  testEnvironment: 'node',
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@modules/(.*)$': '<rootDir>/modules/$1',
  },
  setupFiles: ['<rootDir>/__tests__/helpers/setup.ts'],
  clearMocks: true,
};
