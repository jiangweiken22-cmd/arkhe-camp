import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

// 离线演示包：构建时只收录已审定/已发布内容，draft 一条都不进产物；前端按需懒加载，不进主包
function publishedContent(): Plugin {
  const id = 'virtual:published-content';
  return {
    name: 'published-content',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(resolved) {
      if (resolved !== `\0${id}`) return undefined;
      const items: unknown[] = [];
      for (const dir of ['cards', 'templates', 'rubrics', 'hints', 'roles']) {
        const abs = path.join(repoRoot, 'content', dir);
        for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.json')).sort()) {
          const file = path.join(abs, f);
          this.addWatchFile(file);
          const obj = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (obj.status === 'reviewed' || obj.status === 'published') items.push(obj);
        }
      }
      return `export default ${JSON.stringify(items)};`;
    },
  };
}

export default defineConfig({
  plugins: [react(), publishedContent()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@contracts': path.resolve(repoRoot, 'contracts'),
      '@design': path.resolve(repoRoot, 'design'),
      '@content': path.resolve(repoRoot, 'content'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    fs: {
      allow: [repoRoot],
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
