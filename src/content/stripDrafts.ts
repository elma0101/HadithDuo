/**
 * Production builds must not ship draft hadiths: only `reviewed` content reaches
 * learners. Draft visibility in the app is handled by the registry; this build step
 * also keeps the draft TEXT out of the production JavaScript bundle.
 *
 * Used by the `strip-draft-hadiths` Vite plugin (vite.config.ts, `vite build` only).
 * Dev mode, the tsx server and the tests still import every file unchanged.
 */

const HADITH_FILE = /[\\/]src[\\/]content[\\/]hadiths[\\/][^\\/]+\.json$/;

/**
 * Returns the replacement source for a hadith content module that is not reviewed
 * (`"null"`, which the registry skips), or `null` to keep the module unchanged.
 */
export function stripDraftHadithSource(id: string, code: string): string | null {
  if (!HADITH_FILE.test(id.split('?')[0])) return null;
  try {
    const parsed = JSON.parse(code) as { reviewStatus?: unknown };
    return parsed?.reviewStatus === 'reviewed' ? null : 'null';
  } catch {
    // Not valid JSON: leave it to the JSON loader to report the error.
    return null;
  }
}
