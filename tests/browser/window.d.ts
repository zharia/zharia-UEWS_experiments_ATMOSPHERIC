export {};

declare global {
  interface Window {
    __restoreCalls: Array<{ method: string; args: unknown[] }>;
    __restoredConfig: import('../../src/types/atmosphere').SimulationConfig | null;
  }
}
