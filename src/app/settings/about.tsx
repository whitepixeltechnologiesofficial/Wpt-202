// S-66 About
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { appConfig } from '../../../config/app';
import { appVersion, openWebsite, sendFeedback } from '../../services';
import { t } from '../../text';
import { AppText, Card, LinkButton, Screen } from '../../ui/components';
import { StarPicture } from '../../ui/garden/Garden';
import { spacing } from '../../ui/theme';

export default function AboutScreen() {
  const [version, setVersion] = useState('');
  useEffect(() => void appVersion().then(setVersion), []);
  return (
    <Screen back title={t('about.title')}>
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <View style={{ backgroundColor: '#0B1020', borderRadius: 28, padding: 8 }}><StarPicture size={96} /></View>
        <AppText variant="heading">{appConfig.appName}</AppText>
        <AppText tone="muted">{t('about.version', { version })}</AppText>
      </View>
      <Card style={{ alignItems: 'center', gap: spacing.sm, backgroundColor: '#FFFFFF' }}>
        <Image source={require('../../../assets/wpt-logo-wordmark.png')} style={{ width: 152, height: 60 }} resizeMode="contain" accessibilityLabel={t('about.logoLabel', { company: appConfig.companyName })} />
        <AppText variant="bodyStrong" style={{ color: '#1E2430', textAlign: 'center' }}>{t('about.madeBy', { company: appConfig.companyName })}</AppText>
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        <LinkButton label={t('about.email')} onPress={() => void sendFeedback()} />
        <LinkButton label={t('about.website')} onPress={() => void openWebsite()} />
      </Card>
      <Card style={{ gap: spacing.xs }}>
        <AppText variant="bodyStrong">{t('about.licences')}</AppText>
        <AppText variant="small" tone="muted">{t('about.licencesBody')}</AppText>
      </Card>
    </Screen>
  );
}
