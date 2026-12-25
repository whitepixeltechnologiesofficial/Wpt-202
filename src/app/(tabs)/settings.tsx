// S-60 Settings
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { isOn } from '../../../config/rules';
import { permissionState, requestPermission, updateSettings } from '../../services';
import { t } from '../../text';
import { AppText, Banner, Card, Divider, NavRow, Screen, TimeRow } from '../../ui/components';
import { useApp } from '../../ui/hooks/useApp';
import { NightBanner } from '../../ui/shell/NightBanner';

export default function SettingsScreen() {
  const app = useApp();
  const router = useRouter();
  const [notificationsOff, setNotificationsOff] = useState(false);
  const check = () => void permissionState().then((p) => setNotificationsOff(!p.notifications));
  useEffect(check, []);
  const android = app.platform === 'android';
  return (
    <Screen title={t('settings.title')}>
      <NightBanner />
      {notificationsOff ? <Banner message={t('settings.notificationsOff')} onFix={() => void requestPermission('notifications').then(check)} /> : null}
      <Card style={{ paddingVertical: 4 }}>
        <NavRow icon="moon-outline" label={t('settings.nightSleep')} hint={t('settings.nightSleepHint')} onPress={() => router.push('/settings/night')} />
        <Divider />
        <NavRow icon="flower-outline" label={t('settings.focus')} hint={t('settings.focusHint')} onPress={() => router.push('/settings/focus')} />
        <Divider />
        <NavRow icon="alarm-outline" label={t('settings.alarms')} hint={t('settings.alarmsHint')} onPress={() => router.push('/alarms')} />
        <TimeRow label={t('alarmSettings.defaultWake')} value={app.settings.default_wake_time} onChange={(default_wake_time) => void updateSettings({ default_wake_time })} />
      </Card>
      {android && isOn('SW-05') ? (
        <Card style={{ paddingVertical: 4 }}>
          <NavRow icon="hand-left-outline" label={t('settings.blocking')} hint={t('settings.blockingHint')} onPress={() => router.push('/settings/blocking')} />
          <Divider />
          <NavRow icon="phone-portrait-outline" label={t('settings.phoneSetup')} hint={t('settings.phoneSetupHint')} onPress={() => router.push('/settings/phone-setup')} />
        </Card>
      ) : null}
      {!android ? <Card><AppText>{t('settings.iphoneBlocking')}</AppText></Card> : null}
      <Card style={{ paddingVertical: 4 }}>
        <NavRow icon="shield-checkmark-outline" label={t('settings.privacy')} hint={t('settings.privacyHint')} onPress={() => router.push('/settings/privacy')} />
        <Divider />
        <NavRow icon="help-circle-outline" label={t('settings.help')} hint={t('settings.helpHint')} onPress={() => router.push('/settings/help')} />
        <Divider />
        <NavRow icon="information-circle-outline" label={t('settings.about')} hint={t('settings.aboutHint')} onPress={() => router.push('/settings/about')} />
      </Card>
    </Screen>
  );
}
