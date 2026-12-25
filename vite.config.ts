import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const buildId = Date.now().toString(36);
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Stamp a unique build version into dist/sw.js so every deployment
      // forces browsers/phones to install the new Service Worker and clear stale caches.
      {
        name: 'stamp-service-worker-build-id',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distSwPath = path.resolve(__dirname, 'dist/sw.js');
          if (fs.existsSync(distSwPath)) {
            const raw = fs.readFileSync(distSwPath, 'utf8');
            const stamped = raw.replace(/__SCHOOLSTAGE_BUILD_ID__/g, buildId);
            fs.writeFileSync(distSwPath, stamped, 'utf8');
          }
          const distFcmSwPath = path.resolve(__dirname, 'dist/firebase-messaging-sw.js');
          if (fs.existsSync(distFcmSwPath)) {
            const rawFcm = fs.readFileSync(distFcmSwPath, 'utf8');
            const stampedFcm = `${rawFcm}\n// build:${buildId}\n`;
            fs.writeFileSync(distFcmSwPath, stampedFcm, 'utf8');
          }
        },
      },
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
