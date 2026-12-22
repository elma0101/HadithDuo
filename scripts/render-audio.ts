/**
 * `npm run audio:render [-- --force]`
 * Renders one MP3 per REVIEWED hadith and bundled voice with the Edge neural TTS, plus one
 * timing per word of the hadith `text`, into public/audio/, and writes the manifest.
 * Re-renders only when the text hash or the voice changes (or with --force). Drafts are
 * never rendered. A hadith whose word timings cannot be mapped stops the script.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { edgeVoiceFor, OUTPUT_FORMAT, synthesizeEdge } from '../server/edgeTts.ts';
import {
  AUDIO_MANIFEST_VERSION,
  audioFilePath,
  BUNDLED_AUDIO_FORMAT,
  BUNDLED_AUDIO_KBPS,
  BUNDLED_VOICES,
  timingsFilePath,
  type AudioManifest,
  type AudioManifestEntry,
  type AudioTimingsFile,
} from '../src/content/audioManifest.ts';
import { ALL_HADITH_CONTENT } from '../src/content/registry.ts';
import { splitDisplayWords } from '../src/logic/arabicText.ts';
import { alignWordTimingsStrict } from '../src/logic/wordTimestamps.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDIO_DIR = path.join(ROOT, 'public', 'audio');
const MANIFEST = path.join(AUDIO_DIR, 'manifest.json');
const force = process.argv.includes('--force');
const ATTEMPTS = 3;

const sha256 = (text: string) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function writeAtomic(file: string, data: string | Buffer) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function readManifest(): AudioManifest {
  try {
    const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as AudioManifest;
    if (m.version === AUDIO_MANIFEST_VERSION && Array.isArray(m.entries)) return m;
  } catch {
    // no manifest yet
  }
  return { version: AUDIO_MANIFEST_VERSION, format: BUNDLED_AUDIO_FORMAT, entries: [] };
}

async function synthesizeWithRetries(text: string, edgeVoice: string) {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await synthesizeEdge(text, edgeVoice, {
        format: BUNDLED_AUDIO_FORMAT as OUTPUT_FORMAT,
        synthesisTimeoutMs: 180_000,
        connectionTimeoutMs: 20_000,
      });
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw lastErr;
}

const previous = readManifest();
const reviewed = ALL_HADITH_CONTENT.filter((h) => h.reviewStatus === 'reviewed');
const entries: AudioManifestEntry[] = [];
let rendered = 0;

for (const hadith of reviewed) {
  for (const voice of BUNDLED_VOICES) {
    const edgeVoice = edgeVoiceFor(voice);
    const textSha256 = sha256(hadith.text);
    const audioRel = audioFilePath(voice, hadith.id);
    const timingsRel = timingsFilePath(voice, hadith.id);
    const old = previous.entries.find((e) => e.hadithId === hadith.id && e.voice === voice);
    const filesExist = fs.existsSync(path.join(AUDIO_DIR, audioRel)) && fs.existsSync(path.join(AUDIO_DIR, timingsRel));
    if (!force && old && old.textSha256 === textSha256 && old.edgeVoice === edgeVoice && filesExist && previous.format === BUNDLED_AUDIO_FORMAT) {
      entries.push(old);
      console.log(`= ${hadith.id} ${voice}: up to date`);
      continue;
    }
    process.stdout.write(`… ${hadith.id} ${voice} (${edgeVoice}): rendering`);
    const { buffer, boundaries } = await synthesizeWithRetries(hadith.text, edgeVoice);
    const durationSec = Math.round(((buffer.length * 8) / (BUNDLED_AUDIO_KBPS * 1000)) * 1000) / 1000; // CBR
    const words = splitDisplayWords(hadith.text);
    const alignment = alignWordTimingsStrict(words, boundaries, durationSec);
    if (!alignment.ok) {
      console.error(`\n✖ ${hadith.id} ${voice}: word timings could not be mapped: ${alignment.reason}. Nothing written for it.`);
      process.exit(1);
    }
    const timingsFile: AudioTimingsFile = { hadithId: hadith.id, voice, textSha256, durationSec, words: alignment.timings };
    writeAtomic(path.join(AUDIO_DIR, audioRel), buffer);
    writeAtomic(path.join(AUDIO_DIR, timingsRel), `${JSON.stringify(timingsFile)}\n`);
    entries.push({
      hadithId: hadith.id,
      voice,
      edgeVoice,
      audio: audioRel,
      timings: timingsRel,
      durationSec,
      sizeBytes: buffer.length,
      wordCount: words.length,
      textSha256,
      renderedAt: new Date().toISOString().slice(0, 10),
    });
    rendered += 1;
    console.log(`\r✔ ${hadith.id} ${voice}: ${kb(buffer.length)}, ${durationSec.toFixed(1)} s, ${words.length} words (${Math.round(alignment.matchedRatio * 100)}% matched)`);
  }
}

// Files of hadiths no longer reviewed, or of voices no longer bundled, are removed.
for (const old of previous.entries) {
  if (entries.some((e) => e.hadithId === old.hadithId && e.voice === old.voice)) continue;
  for (const rel of [old.audio, old.timings]) fs.rmSync(path.join(AUDIO_DIR, rel), { force: true });
  console.log(`- ${old.hadithId} ${old.voice}: removed`);
}

entries.sort((a, b) => a.voice.localeCompare(b.voice) || a.hadithId.localeCompare(b.hadithId, 'en', { numeric: true }));
const manifest: AudioManifest = { version: AUDIO_MANIFEST_VERSION, format: BUNDLED_AUDIO_FORMAT, entries };
writeAtomic(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);

const total = entries.reduce((n, e) => n + e.sizeBytes, 0);
const words = entries.reduce((n, e) => n + e.wordCount, 0);
console.log(`\n${rendered} rendered · ${entries.length} file(s) · total ${mb(total)} for ${BUNDLED_VOICES.length} voice(s)`);
if (entries.length > 0) {
  const perHadith = total / entries.length;
  console.log(
    `≈ ${kb(perHadith)} per hadith per voice, ${(total / words / 1024).toFixed(1)} KB per word → 42 hadiths ≈ ${mb(perHadith * 42)} per voice, ${mb(perHadith * 42 * 3)} for 3 voices (budget 30 MB)`
  );
}
