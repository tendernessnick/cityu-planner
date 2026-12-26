import { profiles } from './server/profiles.ts'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  cacheDir: '../开发资料/缓存/vite',
  plugins: [
    react(),
    {
      name: 'profile-data',
      configureServer(server) {
        server.middlewares.use(profiles)
      },
      configurePreviewServer(server) {
        server.middlewares.use(profiles)
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/开发资料/**'] },
  },
  build: { target: 'es2022', assetsInlineLimit: 2048, sourcemap: false, modulePreload: false },
})
