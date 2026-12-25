/** On Alarms and Settings during a night: the way back to S-21 (FR-NI-03). */
import { useRouter } from 'expo-router';
import React from 'react';

import { t } from '../../text';
import { SecondaryButton } from '../components';
import { useApp } from '../hooks/useApp';

export function NightBanner() {
  const app = useApp();
  const router = useRouter();
  if (!app.night) return null;
  return <SecondaryButton label={t(app.night.kind === 'nap' ? 'night.backToNap' : 'night.backToNight')} onPress={() => router.dismissTo('/night/running')} />;
}
