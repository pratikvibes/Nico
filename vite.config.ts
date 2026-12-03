import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

const port = Number(process.env.PORT ?? 8080);
const basePath = process.env.BASE_PATH ?? "/";

// Mirrors Vercel serverless functions locally so AI features work in Replit
// preview without deploying. Production uses the real serverless functions.
function makeApiDevMiddleware(route: string, modulePath: string): Plugin {
  return {
    name: `api-dev-middleware-${route.replace(/\//g, "-")}`,
    configureServer(server) {
      server.middlewares.use(route, async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: "Method not allowed" }));
          return;
        }
        try {
          const { default: handler } = await server.ssrLoadModule(modulePath);
          let raw = "";
          req.on("data", (chunk) => (raw += chunk));
          req.on("end", async () => {
            let body: unknown = {};
            try { body = raw ? JSON.parse(raw) : {}; } catch { /* ignore */ }
            const fakeReq = { method: req.method, body };
            const fakeRes = {
              status(code: number) { res.statusCode = code; return this; },
              json(payload: unknown) {
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify(payload));
              },
            };
            await handler(fakeReq, fakeRes);
          });
        } catch (err) {
          console.error(`[api-dev-middleware ${route}]`, err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Internal error" }));
        }
      });
    },
  };
}

// GET variant — for endpoints like /api/pinterest-preview?url=...
function makeApiGetMiddleware(route: string, modulePath: string): Plugin {
  return {
    name: `api-get-middleware-${route.replace(/\//g, "-")}`,
    configureServer(server) {
      server.middlewares.use(route, async (req, res) => {
        try {
          const { default: handler } = await server.ssrLoadModule(modulePath);
          const fakeReq = { method: req.method, url: req.url, query: Object.fromEntries(new URL(req.url ?? "", "http://localhost").searchParams) };
          const fakeRes = {
            status(code: number) { res.statusCode = code; return this; },
            setHeader(k: string, v: string) { res.setHeader(k, v); return this; },
            json(payload: unknown) {
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(payload));
            },
          };
          await handler(fakeReq, fakeRes);
        } catch (err) {
          console.error(`[api-get-middleware ${route}]`, err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "Internal error" }));
        }
      });
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    runtimeErrorOverlay(),
    makeApiDevMiddleware("/api/ai-reply", path.resolve(import.meta.dirname, "api/ai-reply.ts")),
    makeApiDevMiddleware("/api/ai-image", path.resolve(import.meta.dirname, "api/ai-image.ts")),
    makeApiGetMiddleware("/api/keepalive", path.resolve(import.meta.dirname, "api/keepalive.ts")),
    makeApiGetMiddleware("/api/pinterest-preview", path.resolve(import.meta.dirname, "api/pinterest-preview.ts")),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
