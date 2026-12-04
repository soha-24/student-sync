import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    root: import.meta.dirname,
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const publicDir = path.resolve(import.meta.dirname, '..', 'public');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const publicAssets = path.resolve(publicDir, 'src/assets');
          if (fs.existsSync(publicDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, publicAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    build: {
      outDir: path.resolve(import.meta.dirname, '..', 'public'),
      emptyOutDir: true,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: process.env.VITE_API_ORIGIN || 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  };
});
