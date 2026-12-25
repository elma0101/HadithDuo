import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO_SHOWN_KEY } from './appStorage';
import { MIC_INTRO_STORAGE_KEY } from './hooks/useRecitationFlow';
import { PRE_IMPORT_KEY } from './logic/backup';
import { WEB_COPY_DONE_KEY } from './logic/progressPersistence';
import { PROGRESS_KEY_V4, PROGRESS_KEY_V5 } from './logic/progressStorage';
import { DEVICE_ID_KEY } from './utils/deviceId';
import { STORAGE_AUDIO_PREFIX, STORAGE_TS_PREFIX } from './utils/voicePlayer';

test('storage keys never change: a renamed key would erase what learners saved', () => {
  assert.deepEqual(
    { PROGRESS_KEY_V5, PROGRESS_KEY_V4, DEVICE_ID_KEY, WEB_COPY_DONE_KEY, INTRO_SHOWN_KEY, MIC_INTRO_STORAGE_KEY, STORAGE_AUDIO_PREFIX, STORAGE_TS_PREFIX, PRE_IMPORT_KEY },
    {
      PROGRESS_KEY_V5: 'hadithduo_v5_state',
      PROGRESS_KEY_V4: 'hadithduo_v4_state',
      DEVICE_ID_KEY: 'hadithduo_device_id',
      WEB_COPY_DONE_KEY: 'hadithduo_web_copy_done',
      INTRO_SHOWN_KEY: 'hadithduo_intro_shown_on',
      MIC_INTRO_STORAGE_KEY: 'hadithduo_mic_intro_seen_v1',
      STORAGE_AUDIO_PREFIX: 'hadithduo_audio_v1:',
      STORAGE_TS_PREFIX: 'hadithduo_ts_v1:',
      PRE_IMPORT_KEY: 'hadithduo_pre_import_backup',
    }
  );
});
