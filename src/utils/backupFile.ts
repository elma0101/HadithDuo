/**
 * Hands a backup file to the learner: a download on the web; in the app, the system share
 * sheet (save to Files or Drive, or send it to themselves).
 */
import { isNativeApp } from '../platform';

export type ExportResult = 'done' | 'cancelled' | 'failed';

export async function exportBackupFile(name: string, text: string): Promise<ExportResult> {
  try {
    if (isNativeApp()) return await shareFile(name, text);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'done';
  } catch {
    return 'failed';
  }
}

async function shareFile(name: string, text: string): Promise<ExportResult> {
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ]);
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  try {
    await Share.share({ title: name, files: [uri] });
    return 'done';
  } catch (error) {
    // Closing the share sheet rejects with "Share canceled".
    return /cancel/i.test(error instanceof Error ? error.message : String(error)) ? 'cancelled' : 'failed';
  }
}
