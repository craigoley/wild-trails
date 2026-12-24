/** A short vibration where the device has one (Android browsers; iPhones have none for web pages). It obeys the mute button. */

import { HAPTICS } from '../utils/constants';

export function vibrate(kind: keyof typeof HAPTICS, muted: boolean): void {
  if (muted || typeof navigator.vibrate !== 'function') return;
  navigator.vibrate([...HAPTICS[kind]]);
}
