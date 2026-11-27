import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `vite build --mode artifact` で claude.ai アーティファクト用の固定ファイル名・相対パスの成果物を作る
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  build:
    mode === 'artifact'
      ? {
          outDir: 'dist-artifact',
          chunkSizeWarningLimit: 4000,
          rolldownOptions: {
            output: {
              entryFileNames: 'app.js',
              chunkFileNames: '[name].js',
              assetFileNames: '[name][extname]',
            },
          },
        }
      : { chunkSizeWarningLimit: 4000 },
}))
