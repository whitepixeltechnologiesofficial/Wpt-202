/**
 * The web preview. It behaves like the phone app with permission-free fallbacks: alarms ring inside
 * the open page, and the app list is made up. Phones never use this file.
 */
import { Asset } from 'expo-asset';
import { Linking } from 'react-native';

import { clock } from '../services/clock';
import { soundFiles } from './sounds';
import type { NativePorts } from './types';

const PLATFORM_KEY = 'wpt202a-preview-platform';

export function previewPlatform(): 'android' | 'iphone' {
  try {
    return localStorage.getItem(PLATFORM_KEY) === 'iphone' ? 'iphone' : 'android';
  } catch {
    return 'android';
  }
}
export function setPreviewPlatform(platform: 'android' | 'iphone'): void {
  try {
    localStorage.setItem(PLATFORM_KEY, platform);
  } catch {
    // private browsing: the choice lasts until the page is closed
  }
}

let audio: HTMLAudioElement | null = null;
let quietTimer: ReturnType<typeof setTimeout> | undefined;

function play(sound: string, loop: boolean, volume: number): void {
  audio?.pause();
  const file = soundFiles[sound];
  if (file === undefined) return;
  audio = new Audio(Asset.fromModule(file).uri);
  audio.loop = loop;
  audio.volume = volume;
  audio.play().catch(() => undefined); // browsers may refuse sound before the first tap
}

const APPS = ['Chat', 'Clips', 'Games', 'Mail', 'Music', 'News', 'Notes', 'Photos', 'Reader', 'Shop', 'Social', 'Video'];

export function createPorts(): NativePorts {
  const platform = previewPlatform();
  const android = platform === 'android';
  return {
    alarm: {
      mode: 'app',
      sync: async () => undefined,
      facts: async () => [],
      acknowledge: async () => undefined,
      ringingIds: async () => [],
      startSound: (sound) => play(sound, true, 0.4),
      stop: async () => {
        audio?.pause();
        audio = null;
      },
      snooze: async () => {
        audio?.pause();
        audio = null;
      },
      missionInput: () => {
        if (!audio) return;
        audio.volume = 0.12;
        clearTimeout(quietTimer);
        quietTimer = setTimeout(() => {
          if (audio) audio.volume = 0.4;
        }, 30_000);
      },
      status: async () => ({ allowed: true, exact: true, fullScreen: true, volumePercent: null }),
      request: async () => undefined,
      previewSound: async (sound) => {
        play(sound, false, 0.4);
        const started = audio;
        setTimeout(() => started?.pause(), 6000);
      },
      clear: async () => {
        audio?.pause();
        audio = null;
      },
    },
    session: {
      platform,
      monitored: false,
      steadyClock: () => ({ mono: performance.now() + clock.offset(), boot: String(performance.timeOrigin) }),
      start: async () => undefined,
      update: async () => undefined,
      stop: async () => undefined,
      pass: async () => undefined,
      ensureRunning: async () => undefined,
      events: async () => [],
      isCallActive: () => false,
      blockingSupported: android,
      blockingStatus: () => ({ usageAccess: android, overlay: android }),
      openUsageAccess: () => undefined,
      openOverlayAccess: () => undefined,
      launcherApps: async () =>
        android ? APPS.map((label) => ({ packageName: `preview.${label.toLowerCase()}`, label, icon: '' })) : [],
      neverBlockable: async () => [],
      setDimmed: async () => undefined,
      clear: async () => undefined,
    },
    notify: {
      allowed: async () => true,
      request: async () => true,
      show: async () => undefined,
      cancel: async () => undefined,
      openedByReminder: async () => false,
    },
    device: {
      brand: '',
      model: '',
      os: 'Web preview',
      appVersion: '1.0.0',
      isUnlocked: () => true,
      openAppSettings: () => undefined,
      openEmail: async (to, subject, body) => {
        await Linking.openURL(`mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
        return true;
      },
      openUrl: async (url) => void window.open(url, '_blank', 'noopener'),
      copy: async (text) => {
        await navigator.clipboard?.writeText(text).catch(() => undefined);
      },
      askForRating: async () => undefined,
      haptic: () => undefined,
    },
  };
}
