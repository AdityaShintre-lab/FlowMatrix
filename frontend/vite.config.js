import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function manualChunks(id) {
  if (!id.includes('node_modules') || id.endsWith('.css')) return undefined;
  if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
  if (/node_modules\/cytoscape/.test(id)) return 'cytoscape';
  if (/node_modules\/lucide-react\//.test(id)) return 'icons';
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: { output: { manualChunks } },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
      },
    },
  },
});
