import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // 2026-12-03：主包一度 455 kB（gzip 131 kB），单文件太大意味着首屏要等整包解析。
    // 把不会变的框架单独拆出来：框架包可长期缓存，业务代码改动不会让它失效。
    rollupOptions: {
      output: {
        // rolldown-vite 的 manualChunks 只接受函数形式，对象写法会报 TS2769。
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules[\\/](react|react-dom|scheduler|react-router)/.test(id)) return 'react-vendor'
          return undefined
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8135',
        changeOrigin: true,
      },
    },
  },
})
