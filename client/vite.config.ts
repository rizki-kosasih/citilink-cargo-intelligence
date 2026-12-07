import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(__dirname),
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three') || id.includes('@react-three') || id.includes('camera-controls')) return 'three';
          if (id.includes('node_modules/echarts') || id.includes('zrender')) return 'echarts';
          if (id.includes('jspdf')) return 'pdf';
          return undefined;
        },
      },
    },
  },
});
