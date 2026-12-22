/** `npm run content:index`: regenerates src/content/hadithFiles.generated.ts from the folder. */
import { writeHadithIndex } from '../src/content/writeHadithFile.ts';

const { path, changed } = writeHadithIndex();
console.log(changed ? `Updated ${path}` : `${path} is up to date`);
