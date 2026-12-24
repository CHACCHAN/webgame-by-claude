import { describe, expect, it } from 'vitest';
import { qualityProfile, restoreSettings, useSettings } from './settings';

describe('restoring drawing settings', () => {
  const defaults = useSettings.getInitialState();
  it.each(['low', 'high'] as const)('recovers the device default %s without losing other preferences', quality => {
    const base = { ...defaults, quality };
    const s = restoreSettings({
      quality: 'low,ultra', timeOfDay: 'noon', courseId: 'constructor', resolutionScale: 0,
      upscaleMode: 'toString', upscale: 'yes', sharpness: null, backend: 'invalid', stereo: 'jukebox',
      masterVolume: 0.36, autoShift: false, set: null,
    }, base);
    expect(s).toEqual({ ...base, masterVolume: 0.36, autoShift: false });
    expect(qualityProfile(s.quality, s.resolutionScale).pixelRatio).toBeGreaterThan(0);
    expect(restoreSettings(null, base)).toBe(base);
  });

  it('respects valid per-field choices and slider limits', () => {
    const custom = { quality: 'ultra', resolutionScale: 0.5, backend: 'webgl2', upscale: true,
      courseId: 'kirifuri-lakeside', timeOfDay: 'rain', upscaleMode: 'native', sharpness: 0, stereo: 'tenrou' };
    expect(restoreSettings(custom, defaults)).toEqual({ ...defaults, ...custom });
    expect(restoreSettings({ ...custom, sharpness: 1, resolutionScale: 1 }, defaults).sharpness).toBe(1);
  });
});
