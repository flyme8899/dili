import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

function legacyLabRedirectPlugin(): Plugin {
  const redirectMiddleware = (
    req: { url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: () => void },
    next: () => void,
  ) => {
    const rawUrl = req.url ?? '';
    const [pathname, search = ''] = rawUrl.split('?');
    const match = pathname.match(/^\/lab-([a-z0-9]+)\.html$/i);
    if (match) {
      const target = `/${match[1].toLowerCase()}${search ? `?${search}` : ''}`;
      res.statusCode = 301;
      res.setHeader('Location', target);
      res.end();
      return;
    }
    next();
  };

  return {
    name: 'legacy-lab-html-redirect',
    configureServer(server) {
      server.middlewares.use(redirectMiddleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirectMiddleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), legacyLabRedirectPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react') || id.includes('scheduler')) return 'vendor-react';
          if (id.includes('three')) return 'vendor-three';
          if (id.includes('d3-') || id.includes('topojson') || id.includes('world-atlas')) return 'vendor-d3';
          return undefined;
        },
      },
    },
  },
});
