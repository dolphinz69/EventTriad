import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';

function planningApi(): Plugin {
  function mount(server: ViteDevServer | PreviewServer) {
    const env = loadEnv(server.config.mode, server.config.envDir || server.config.root, 'GEMINI_');
    if (env.GEMINI_API_KEY) process.env.GEMINI_API_KEY ??= env.GEMINI_API_KEY;
    if (env.GEMINI_MODEL) process.env.GEMINI_MODEL ??= env.GEMINI_MODEL;
    server.middlewares.use('/api/plan', async (req, res, next) => {
      try {
        const { default: handler } = await import('./api/plan');
        await handler(req, res);
      } catch (error) {
        if (res.headersSent) res.destroy();
        else next(error);
      }
    });
  }
  return { name: 'eventtriad-local-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig({ plugins: [planningApi()], esbuild: { jsx: 'automatic' } });
