import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import {serviceWorker} from './src/pwa/precache';

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: {
    // HMR can be disabled via DISABLE_HMR env var to prevent flickering during automated edits.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
  build: {
    target: 'es2020',
    minify: 'terser',
    terserOptions: {
      compress: {
        // Errors stay in production so a fault can be diagnosed; the rest is stripped.
        drop_console: ['log', 'info', 'debug', 'warn'],
        drop_debugger: true,
        passes: 2,
      },
    },
    rollupOptions: {
      output: {
        manualChunks: {
          // Every preset (roadmap 1.17): data that seldom changes, out of the app's own chunk.
          presets: ['./src/presets/index.ts'],
          // react-dom/client by name: it is what main.tsx imports, and 'react-dom' alone misses it.
          'vendor-react': ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'],
          'vendor-motion': ['motion'],
          'vendor-icons': ['lucide-react'],
          'vendor-firebase': ['firebase/app', 'firebase/analytics'],
          // The demo pictures' drawing code (roadmap 1.41), which seldom changes: out of the app's own chunk, near its 500 kB limit.
          demos: ['./src/demos/demos.ts'],
          // The Rack's sounds and panels (PLAN 27), for the same reason.
          rack: ['./src/rack/patches.ts', './src/rack/sections.ts', './src/components/RackPanel.tsx', './src/components/RackSectionPanel.tsx'],
        },
      },
    },
    sourcemap: false,
  },
});
