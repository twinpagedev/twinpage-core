import path from "node:path";
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(__dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.toml" },
        remoteBindings: false,
        miniflare: {
          // no local headless browser in tests: pre-rendering is tested with a fake renderer
          // existing tests were written for the old defaults (twin for AI crawlers, additions on);
          // the new safer defaults have their own tests (test/defaults.test.ts) that clear these
          bindings: { DASHBOARD_TOKEN: "test-token", TEST_MIGRATIONS: migrations, PRERENDER: "false", SCHEMA: "false", TWIN_MODE: "crawlers", ROBOTS_SIGNALS: "true", RSL: "true", AGENT_ENDPOINT: "true" },
        },
      }),
    ],
    test: {
      setupFiles: ["./test/apply-migrations.ts"],
      // node-html-markdown -> node-html-parser -> css-select -> css-what ship CJS with
      // extensionless ESM imports; pre-bundle them so workerd's module loader resolves them.
      deps: {
        optimizer: {
          ssr: { enabled: true, include: ["node-html-markdown", "node-html-parser"] },
        },
      },
    },
  };
});
