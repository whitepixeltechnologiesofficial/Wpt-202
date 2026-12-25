/** S-05: why the app asks, always before the phone's own question (PRD 9.1.1). */
import React from 'react';

import { requestPermission } from '../../services';
import type { PermissionKind } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, BottomSheet, PrimaryButton, SecondaryButton } from '../components';

export function PermissionSheet({ kind, onClose }: { kind: PermissionKind | null; onClose: () => void }) {
  return (
    <BottomSheet visible={kind !== null} onClose={onClose} title={t('onboarding.permissionSheetTitle')} closeLabel={t('onboarding.permissionNotNow')}>
      <AppText>{kind ? t(`permissions.${kind}.explainer` as TextKey) : ' '}</AppText>
      <PrimaryButton label={t('onboarding.permissionContinue')} onPress={() => { if (kind) void requestPermission(kind).finally(onClose); }} />
      <SecondaryButton label={t('onboarding.permissionNotNow')} onPress={onClose} />
    </BottomSheet>
  );
}
