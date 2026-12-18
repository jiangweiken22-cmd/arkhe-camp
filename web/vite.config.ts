import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

// 演示构建专用离线内容包：仅在显式设置 VITE_DEMO_CONTENT=1 时启用，收录 reviewed/published，排除 draft。
// 默认正式构建不注册任何内容收录逻辑，dist 中不产出该分包。
function demoContentPlugin(enabled: boolean): Plugin {
  const id = 'virtual:published-content';
  return {
    name: 'demo-published-content',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    load(resolved) {
      if (resolved !== `\0${id}`) return undefined;
      if (!enabled) return 'export default [];';
      const items: unknown[] = [];
      for (const dir of ['cards', 'templates', 'rubrics', 'hints', 'roles', 'lectures', 'ranges']) {
        const abs = path.join(repoRoot, 'content', dir);
        if (!fs.existsSync(abs)) continue;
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const demoContentEnabled =
    env.VITE_DEMO_CONTENT === '1' || process.env.VITE_DEMO_CONTENT === '1';

  return {
    plugins: [react(), demoContentPlugin(demoContentEnabled)],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@contracts': path.resolve(repoRoot, 'contracts'),
        '@design': path.resolve(repoRoot, 'design'),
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
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/react/') ||
              id.includes('node_modules/scheduler')
            ) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/pocketbase')) {
              return 'vendor-pb';
            }
            if (id.includes('node_modules/@excalidraw/excalidraw/dist/prod/index')) {
              return 'vendor-excalidraw';
            }
            return undefined;
          },
        },
      },
    },
  };
});
