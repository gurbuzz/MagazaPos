import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron'
import renderer from 'vite-plugin-electron-renderer'
import path from 'path'

// Linux inotify watches are shared with the editor and other projects. Poll
// a small set of development files instead of failing when that pool is full.
const devWatch = {
  usePolling: process.platform === 'linux',
  interval: 750,
  binaryInterval: 1500,
  ignored: ['**/release/**', '**/data/**', '**/dist/**', '**/dist-electron/**', '**/*.db', '**/*.db-*'],
}

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    electron([
      {
        // Main-process entry point of the Electron App.
        entry: 'src/main/index.ts',
        onstart(options) {
          options.startup(['.', '--no-sandbox'])
        },
        vite: {
          build: {
            watch: command === 'serve' ? { chokidar: devWatch } : null,
            outDir: 'dist-electron/main',
            rollupOptions: {
              external: [
                '@prisma/client',
                'electron-updater',
                '.prisma/client',
                /^\.prisma\/.*/,
                /^@prisma\/.*/,
                'multer',
                'express',
                'cors',
                'dotenv',
                'xlsx',
                'path',
                'fs',
                'os',
                'net',
                'http',
                'https',
                'crypto',
                'child_process',
                'stream',
                'url',
                'util',
                'events',
                'buffer',
                'querystring',
                'zlib',
              ],
            },
          },
        },
      },
      {
        entry: 'src/preload/index.ts',
        onstart(options) {
          options.reload()
        },
        vite: {
          build: {
            watch: command === 'serve' ? { chokidar: devWatch } : null,
            outDir: 'dist-electron/preload',
          },
        },
      },
    ]),
    renderer(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    watch: devWatch,
    proxy: {
      '/api': {
        target: 'http://localhost:3782',
        changeOrigin: true,
      },
    },
  },
}))
