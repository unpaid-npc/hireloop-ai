import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'HireLoop AI — Career Page Auto-Fill Assistant',
    version: '0.1.0',
    description:
      'Human-in-the-Loop AI Auto-Fill & Self-Learning Career Portal Assistant',
    permissions: ['storage', 'activeTab', 'scripting'],
    host_permissions: [
      '*://*.myworkdayjobs.com/*',
      '*://*.greenhouse.io/*',
      '*://*.lever.co/*',
      '*://*.ashbyhq.com/*',
      '*://*.smartrecruiters.com/*',
      '*://*.workable.com/*',
      '*://*.bamboohr.com/*',
      'http://127.0.0.1:4173/*',
      'http://localhost:4173/*',
      'http://127.0.0.1:8000/*',
      'http://localhost:8000/*',
    ],
  },
});
