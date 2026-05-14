import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'StorageBerry',
        short_name: 'Berry',
        description: 'Minimal Cloud Storage',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' }
        ]
      }
    })
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:5000',
      '/s': 'http://localhost:5000',
      '/dav': 'http://localhost:5000',
      '/cdav': 'http://localhost:5000',
      '/public-api': 'http://localhost:5000',
      '/previews': 'http://localhost:5000'
    }
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: 'esbuild'
  }
});
