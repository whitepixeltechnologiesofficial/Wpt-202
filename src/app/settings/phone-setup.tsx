// S-04 Phone setup, reopened from Settings [Android]
import { useRouter } from 'expo-router';
import React from 'react';

import { setAppFlag } from '../../services';
import { t } from '../../text';
import { PrimaryButton, Screen } from '../../ui/components';
import { BrandGuide } from '../../ui/shell/BrandGuide';

export default function PhoneSetupScreen() {
  const router = useRouter();
  return (
    <Screen back title={t('onboarding.brandGuideTitle')} footer={<PrimaryButton label={t('onboarding.brandGuideDone')} onPress={() => void setAppFlag('phoneSetupDone').then(() => router.back())} />}>
      <BrandGuide />
    </Screen>
  );
}
