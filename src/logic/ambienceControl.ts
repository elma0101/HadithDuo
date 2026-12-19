export interface AmbienceTarget {
  active: boolean;
  ducked: boolean;
  targetGain: number;
}

export const AMBIENCE_NORMAL_GAIN = 0.85;
export const AMBIENCE_DUCKED_GAIN = 0.2;
/** Fully muted while the learner records a recitation (keeps the mic input clean). */
export const AMBIENCE_RECORDING_GAIN = 0.0001;

export function computeAmbienceTarget(params: {
  soundEnabled: boolean;
  fajrAmbienceEnabled: boolean;
  isVoiceActive: boolean;
  isRecording?: boolean;
}): AmbienceTarget {
  const { soundEnabled, fajrAmbienceEnabled, isVoiceActive, isRecording = false } = params;
  if (!soundEnabled || !fajrAmbienceEnabled) {
    return {
      active: false,
      ducked: false,
      targetGain: 0,
    };
  }

  if (isRecording) {
    return {
      active: true,
      ducked: true,
      targetGain: AMBIENCE_RECORDING_GAIN,
    };
  }

  return {
    active: true,
    ducked: isVoiceActive,
    targetGain: isVoiceActive ? AMBIENCE_DUCKED_GAIN : AMBIENCE_NORMAL_GAIN,
  };
}
