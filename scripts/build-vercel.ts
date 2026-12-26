/**
 * `npm run build:vercel`: packs the recitation API as one function in `.vercel/output`
 * (Vercel's Build Output API, version 3). Only the API: the web app is not published.
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { stripDraftHadithSource } from '../src/content/stripDrafts';

const out = path.resolve('.vercel/output');
const fn = path.join(out, 'functions/api.func');
fs.rmSync(out, { recursive: true, force: true });

await build({
  configFile: false,
  envDir: false,
  logLevel: 'warn',
  plugins: [
    {
      name: 'strip-draft-hadiths',
      enforce: 'pre',
      transform(code, id) {
        const replacement = stripDraftHadithSource(id, code);
        return replacement === null ? null : { code: replacement, map: null };
      },
    },
  ],
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'server/vercel.ts',
    outDir: fn,
    target: 'node22',
    copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } },
  },
});

const write = (file: string, value: unknown) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
write(path.join(fn, '.vc-config.json'), {
  runtime: 'nodejs22.x',
  handler: 'index.mjs',
  launcherType: 'Nodejs',
  shouldAddHelpers: false, // the recording's body is read by the app itself
  maxDuration: 60,
  regions: ['cdg1'], // Paris
});
write(path.join(out, 'config.json'), {
  version: 3,
  routes: [{ src: '/(api/.*|privacy|delete)', dest: '/api' }],
  // The circle erases what is too old, once a day (the free plan's limit).
  crons: [{ path: '/api/circle/clean-up', schedule: '0 3 * * *' }],
});
fs.mkdirSync(path.join(out, 'static'), { recursive: true });
console.log('Vercel function written to .vercel/output');
