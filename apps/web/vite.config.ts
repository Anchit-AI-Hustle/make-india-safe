import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Pages that run the engine need cross-origin isolation for threads. public/_headers sets the same in production.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' };
export default defineConfig({ plugins: [react()], build: { target: 'es2023', chunkSizeWarningLimit: 900 }, server: { headers, proxy: { '/api': 'http://localhost:8787' } } });
