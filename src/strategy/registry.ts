import type { Strategy } from "./types.js";
import { SmartMoneyCopyStrategy } from "./smart-money-copy.js";

const registry = new Map<string, () => Strategy>();

registry.set("smart-money-copy", () => new SmartMoneyCopyStrategy());

export function registerStrategy(id: string, factory: () => Strategy): void {
  registry.set(id, factory);
}

export function getStrategy(id: string): Strategy {
  const factory = registry.get(id);
  if (!factory) {
    throw new Error(
      `Unknown strategy "${id}". Available: ${[...registry.keys()].join(", ")}`,
    );
  }
  return factory();
}

export function listStrategies(): string[] {
  return [...registry.keys()];
}
