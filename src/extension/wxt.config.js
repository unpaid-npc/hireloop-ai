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
      '*://*.workday.com/*',
      '*://*.greenhouse.io/*',
      '*://*.lever.co/*',
      '*://*.ashbyhq.com/*',
      '*://*.smartrecruiters.com/*',
      '*://*.workable.com/*',
      '*://*.bamboohr.com/*',
      'http://127.0.0.1:4173/*',
      'http://localhost:4173/*',
      'http://127.0.0.1:4174/*',
      'http://localhost:4174/*',
      'http://127.0.0.1:8000/*',
      'http://localhost:8000/*',
      'http://127.0.0.1:8002/*',
      'http://localhost:8002/*',
    ],
  },
  hooks: {
    'build:manifestGenerated': (_wxt, manifest) => {
      manifest.content_scripts = manifest.content_scripts || [];
      const hasWebBridge = manifest.content_scripts.some(
        (entry) => Array.isArray(entry.js) && entry.js.includes('webBridge.js'),
      );
      if (!hasWebBridge) {
        manifest.content_scripts.push({
          matches: [
            'http://127.0.0.1:5173/*',
            'http://localhost:5173/*',
            'http://127.0.0.1:5174/*',
            'http://localhost:5174/*',
          ],
          js: ['webBridge.js'],
          run_at: 'document_start',
        });
      }
    },
  },
});
