import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

// Cezar worktrees live below .ai in this checkout. Only test this checkout's sources,
// not sibling branches reached through the local junction.
export default defineConfig(async (env) => mergeConfig(await viteConfig(env), {
  test: { include: ["src/**/*.test.ts"] },
}));
