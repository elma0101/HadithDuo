/**
 * Android: a web page's sounds follow the media volume, not the phone's silent mode. So the app
 * asks for the mode at the start and each time it comes back. The hadith audio is not affected.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { setDeviceSilent } from './sound';

/** App-local native plugin (RingerModePlugin.java). */
const RingerMode = registerPlugin<{ get(): Promise<{ normal: boolean }> }>('RingerMode');

export async function refreshDeviceSilent(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  try {
    setDeviceSilent(!(await RingerMode.get()).normal);
  } catch {
    // Unknown mode: the effects keep their own setting.
  }
}
