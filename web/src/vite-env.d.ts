/// <reference types="vite/client" />

declare module 'virtual:published-content' {
  const items: import('@/types/domain').ContentItemWrapper['payload'][];
  export default items;
}
