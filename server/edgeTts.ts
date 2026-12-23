/**
 * Edge neural Arabic TTS, shared by the dev `/api/tts` routes (server.ts) and
 * `npm run audio:render`. Returns the MP3 bytes and Edge's raw word boundaries.
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { parseEdgeWordBoundaries, type RawTranscribedWord } from '../src/logic/wordTimestamps.ts';

/** App voice id → Edge neural voice. Charon (ar-SA-HamedNeural) is the default. */
export const EDGE_VOICE_BY_APP_VOICE = {
  Charon: 'ar-SA-HamedNeural',
  Fenrir: 'ar-AE-HamdanNeural',
  Puck: 'ar-JO-TaimNeural',
} as const;
export type NeuralVoiceId = keyof typeof EDGE_VOICE_BY_APP_VOICE;
export const DEFAULT_NEURAL_VOICE: NeuralVoiceId = 'Charon';

export function edgeVoiceFor(appVoice: string): string {
  return EDGE_VOICE_BY_APP_VOICE[appVoice as NeuralVoiceId] ?? EDGE_VOICE_BY_APP_VOICE[DEFAULT_NEURAL_VOICE];
}

export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface EdgeSynthesisOptions {
  format?: OUTPUT_FORMAT;
  connectionTimeoutMs?: number;
  synthesisTimeoutMs?: number;
}

/** One synthesis with one Edge voice (no fallback). */
export async function synthesizeEdge(
  text: string,
  edgeVoice: string,
  options: EdgeSynthesisOptions = {}
): Promise<{ buffer: Buffer; boundaries: RawTranscribedWord[] }> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: options.connectionTimeoutMs ?? 10_000,
    synthesisTimeoutMs: options.synthesisTimeoutMs ?? 25_000,
  });
  try {
    await tts.setMetadata(edgeVoice, options.format ?? OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: true,
    });
    const { audioStream, metadataStream } = tts.toStream(escapeSsmlText(text));
    const chunks: Buffer[] = [];
    const metaChunks: string[] = [];
    metadataStream?.on('data', (chunk: Buffer | string) => {
      metaChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf-8'));
    });
    for await (const chunk of audioStream) chunks.push(Buffer.from(chunk));
    // Give the metadata stream a tick to flush any trailing JSON frame
    await new Promise((r) => setTimeout(r, 30));
    const buffer = Buffer.concat(chunks);
    if (buffer.length < 100) throw new Error('Neural TTS returned empty audio');
    return { buffer, boundaries: parseEdgeWordBoundaries(metaChunks) };
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close errors
    }
  }
}

export { OUTPUT_FORMAT };
