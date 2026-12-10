import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@main': resolve('src/main')
      }
    },
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts')
        }
      }
    }
  },
  preload: {
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    },
    build: {
      rollupOptions: {
        external: ['electron'],
        input: {
          'chrome-preload': resolve(__dirname, 'src/preload/chrome-preload.ts'),
          'page-preload': resolve(__dirname, 'src/preload/page-preload.ts'),
          'overlay-preload': resolve(__dirname, 'src/preload/overlay-preload.ts'),
          'installer-preload': resolve(__dirname, 'src/preload/installer-preload.ts')
        },
        output: {
          format: 'cjs',
          entryFileNames: '[name].cjs'
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@renderer': resolve('src/renderer')
      }
    },
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          chrome: resolve(__dirname, 'src/renderer/chrome.html'),
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
          installer: resolve(__dirname, 'src/renderer/installer.html')
        }
      }
    }
  }
})
