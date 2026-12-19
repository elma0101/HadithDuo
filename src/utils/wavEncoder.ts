/**
 * Re-encodes a recorded clip (webm/opus, mp4/aac…) as 16 kHz mono 16-bit PCM WAV.
 * Speech-to-text needs no more; a 90 s clip is ~2.9 MB. Returns null when the
 * browser cannot decode the clip (the caller then uploads the original blob).
 */
export const WAV_SAMPLE_RATE = 16000;

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ??
    null
  );
}

export async function encodeRecordingAsWav(blob: Blob): Promise<Blob | null> {
  const Ctor = getAudioContextCtor();
  if (!Ctor || typeof OfflineAudioContext === 'undefined') return null;

  const encoded = await blob.arrayBuffer();
  const decodeCtx = new Ctor();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(encoded.slice(0));
  } finally {
    void decodeCtx.close().catch(() => {});
  }
  if (decoded.length === 0) return null;

  const frameCount = Math.max(1, Math.ceil(decoded.duration * WAV_SAMPLE_RATE));
  const offline = new OfflineAudioContext(1, frameCount, WAV_SAMPLE_RATE);
  const source = offline.createBufferSource();
  source.buffer = decoded; // multi-channel input is down-mixed to the mono destination
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  return new Blob([pcm16Wav(rendered.getChannelData(0), WAV_SAMPLE_RATE)], { type: 'audio/wav' });
}

export function pcm16Wav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}
