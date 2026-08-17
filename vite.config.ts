// AutoGod Vite configuration — Lovable-independent.
//
// Replaces @lovable.dev/vite-tanstack-config with the same explicit
// plugins the preset was already bundling. The behaviour is functionally
// identical for non-Lovable deployments:
//   - tanstackStart   (from @tanstack/react-start/plugin/vite)
//   - viteReact       (from @vitejs/plugin-react)
//   - tailwindcss     (from @tailwindcss/vite)
//   - tsConfigPaths   (from vite-tsconfig-paths)
//   - nitro           (build-only, Cloudflare-module preset)
//   - VITE_* env injection (manual)
//   - @ path alias
//   - React/TanStack dedupe
//   - lightningcss CSS transformer
import { defineConfig, loadEnv, type PluginOption, type UserConfig } from "vite";
import { resolve } from "node:path";

const root = process.cwd();

// VITE_* env vars → import.meta.env.VITE_* (client-safe)
function buildEnvDefine(mode: string): Record<string, string> {
  const loaded = loadEnv(mode, root, "VITE_");
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(loaded)) {
    out[`import.meta.env.${key}`] = JSON.stringify(value);
  }
  return out;
}

export default defineConfig(async ({ command, mode }) => {
  const isDevBuild = command === "build" && mode === "development";

  // Lazy-load the plugins so this file remains importable by Vite's
  // config loader without paying the import cost up-front.
  const [{ tanstackStart }, viteReactMod, tailwindcssMod, tsConfigPathsMod] = await Promise.all([
    import("@tanstack/react-start/plugin/vite"),
    import("@vitejs/plugin-react"),
    import("@tailwindcss/vite"),
    import("vite-tsconfig-paths"),
  ]);

  const internalPlugins: PluginOption[] = [];

  // TanStack devtools — dev-only, optional
  if (mode === "development") {
    try {
      const { devtools } = await import("@tanstack/devtools-vite");
      internalPlugins.push(
        devtools({
          logging: false,
          eventBusConfig: { enabled: false },
          enhancedLogs: { enabled: false },
          consolePiping: { enabled: false },
          removeDevtoolsOnBuild: false,
          injectSource: { enabled: true },
        }),
      );
    } catch {
      // @tanstack/devtools-vite is optional — skip if not installed
    }
  }

  // Tailwind CSS 4 plugin
  internalPlugins.push(tailwindcssMod.default());

  // tsconfig path resolution + @ alias
  internalPlugins.push(tsConfigPathsMod.default({ projects: ["./tsconfig.json"] }));

  // TanStack Start (SSR + server-fn runtime). Redirect the bundled
  // server entry to src/server.ts (our SSR error wrapper).
  internalPlugins.push(
    tanstackStart({
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/server/**"],
          specifiers: ["server-only"],
        },
      },
      server: { entry: "server" },
    }),
  );

  // Nitro build (Cloudflare-module preset)
  if (command === "build") {
    try {
      const nitroMod = await import("nitro/vite");
      internalPlugins.push(
        nitroMod.nitro({
          preset: "cloudflare-pages",
        }),
      );
    } catch (err) {
      console.warn(
        "[vite.config] nitro/vite not available — skipping Cloudflare build target.",
        err instanceof Error ? err.message : "",
      );
    }
  }

  // React Fast Refresh / JSX
  internalPlugins.push(viteReactMod.default());

  const config: UserConfig = {
    define: buildEnvDefine(mode),
    ...(isDevBuild
      ? {
          environments: {
            client: {
              define: { "process.env.NODE_ENV": JSON.stringify("development") },
            },
          },
          esbuild: { keepNames: true },
        }
      : {}),
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": resolve(root, "src") },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    plugins: internalPlugins,
    server: {
      host: "::",
      port: Number(process.env.PORT) || 3000,
    },
  };

  return config;
});
