import { defineConfig } from "vitest/config";
// Use the client workspace's @vitejs/plugin-react (v4) for JSX transformation in tests.
// @ts-ignore — resolved from client workspace at runtime
import react from "./client/node_modules/@vitejs/plugin-react/dist/index.js";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    setupFiles: ["tests/client/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
    },
  },
});
