import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';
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

/**
 * Dev server: a change to a hadith JSON file (or the generated import list) sends a custom
 * event instead of a hot update. The learner app reloads on it; the review screen, which
 * writes these files itself through the dev API, keeps its state.
 */
function hadithContentChanges(): Plugin {
  const contentDir = path.resolve(__dirname, 'src/content/hadiths') + path.sep;
  const indexFile = path.resolve(__dirname, 'src/content/hadithFiles.generated.ts');
  return {
    name: 'hadith-content-changes',
    apply: 'serve',
    handleHotUpdate({file, server}) {
      const resolved = path.resolve(file);
      if (!resolved.startsWith(contentDir) && resolved !== indexFile) return;
      server.ws.send({type: 'custom', event: 'hadithduo:content-changed', data: {file: path.basename(resolved)}});
      return [];
    },
  };
}

export default defineConfig(({mode}) => {
  // Mobile builds (`npm run build:mobile`, `.env.mobile`) must know the hosted API address:
  // relative /api URLs reach nothing inside Capacitor.
  if (mode === 'mobile' && !loadEnv(mode, process.cwd(), 'VITE_').VITE_API_BASE_URL) {
    throw new Error('VITE_API_BASE_URL is missing: copy .env.mobile.example to .env.mobile and set it.');
  }
  return {
    plugins: [stripDraftHadiths(), hadithContentChanges(), react(), tailwindcss()],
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
