import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],
    server: {
        host: '127.0.0.1',
        port: 5173,
        strictPort: true,
        proxy: {
            '/api': 'http://127.0.0.1:18765',
            '/login': 'http://127.0.0.1:18765',
            '/logout': 'http://127.0.0.1:18765'
        }
    }
});