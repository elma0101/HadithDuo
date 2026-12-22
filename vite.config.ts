import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {stripDraftHadithSource} from './src/content/stripDrafts';

/** Production builds ship reviewed hadiths only: draft JSON files become `null`. */
function stripDraftHadiths(): Plugin {
  return {
    name: 'strip-draft-hadiths',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const replacement = stripDraftHadithSource(id, code);
      return replacement === null ? null : {code: replacement, map: null};
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [stripDraftHadiths(), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Set DISABLE_HMR=true to turn off hot reloading and file watching, e.g. in hosted
      // editors that rewrite files often (the project can still be opened in AI Studio).
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
