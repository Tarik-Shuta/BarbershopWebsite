import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

// The shop runs on Europe/Sarajevo time. Tests run the browser in another zone,
// so a helper that slips into the visitor's local time fails here first.
process.env.TZ = "America/New_York";

export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
}));
