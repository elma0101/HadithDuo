import type { ContentOptions } from './registry';

/**
 * Content visibility for the browser app: draft hadiths only appear in dev builds.
 * (`import.meta.env` is undefined outside Vite, e.g. when a test imports a component.)
 */
export const CLIENT_CONTENT_OPTIONS: ContentOptions = {
  includeDrafts: Boolean(import.meta.env?.DEV),
};
