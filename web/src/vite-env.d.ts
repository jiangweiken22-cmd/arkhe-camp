/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEMO_CONTENT?: string;
  readonly VITE_PB_URL?: string;
  readonly VITE_TUTOR_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'virtual:published-content' {
  const items: import('@/types/domain').ContentItemWrapper['payload'][];
  export default items;
}
