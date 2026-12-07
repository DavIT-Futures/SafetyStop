// Re-export the native module. On web, it will be resolved to DiveComputerModule.web.ts
// and on native platforms to DiveComputerModule.ts
export { default } from './src/DiveComputerModule';
export * from './src/DiveComputer.types';
