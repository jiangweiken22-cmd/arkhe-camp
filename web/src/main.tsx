import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from '@/App';
import { I18nProvider } from '@/i18n';
import '@/styles/app.css';

// 注册 PWA Service Worker，支持安装到桌面与本机 Arkhe-OS 并排开窗
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 忽略本地预览非 HTTPS 情况
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>,
);
