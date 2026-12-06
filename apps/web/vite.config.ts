import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function devClientErrorLogger(): Plugin {
  return {
    name: 'dev-client-error-logger',
    configureServer(server) {
      server.middlewares.use('/__dev/client-error', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let raw = '';
        req.on('data', (chunk: Buffer) => {
          raw += chunk.toString('utf8');
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(raw) as {
              source?: string;
              message?: string;
              requestId?: string;
              details?: unknown;
              stack?: string;
            };
            const reqTag = payload.requestId ? ` [${payload.requestId}]` : '';
            console.error(
              `[CLIENT ERROR] (${payload.source ?? 'web'}) ${payload.message ?? 'Unknown error'}${reqTag}`,
            );
            if (payload.details !== undefined) {
              console.error('[CLIENT ERROR details]', JSON.stringify(payload.details));
            }
            if (payload.stack) {
              console.error(payload.stack);
            }
          } catch {
            console.error('[CLIENT ERROR] Malformed error payload:', raw.slice(0, 500));
          }
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devClientErrorLogger()],
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@adpilot/shared': path.resolve(__dirname, '../../packages/shared/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts': ['recharts'],
          'vendor-table': ['@tanstack/react-table', '@tanstack/react-query'],
          'vendor-ui': ['lucide-react', 'cmdk', 'sonner'],
        },
      },
    },
  },
  server: {
    port: 3000,
  },
  preview: {
    port: 3000,
  },
});
