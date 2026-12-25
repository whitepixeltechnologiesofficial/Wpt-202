// S-61 Blocked and allowed apps [Android]
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Image, TextInput, View } from 'react-native';

import { isOn } from '../../../config/rules';
import { getBlockingData, permissionState, saveBlockList, updateSettings } from '../../services';
import type { BlockingData, BlockingStatus, BlockListName, PermissionKind } from '../../services';
import { t } from '../../text';
import { AppText, Banner, Card, Chip, Screen, Toggle } from '../../ui/components';
import { Switch } from '../../ui/components/Switch';
import { useApp } from '../../ui/hooks/useApp';
import { PermissionSheet } from '../../ui/shell/PermissionSheet';

import { minTouchSize, radius, spacing, useTheme } from '../../ui/theme';

export default function BlockingScreen() {
  const app = useApp();
  const { colors, text } = useTheme();
  const [data, setData] = useState<BlockingData | null>(null);
  const [status, setStatus] = useState<BlockingStatus | null>(null);
  const [list, setList] = useState<BlockListName>('focus');
  const [search, setSearch] = useState('');
  const [ask, setAsk] = useState<PermissionKind | null>(null);
  const separate = isOn('SW-10') && !app.settings.same_block_list;

  const check = useCallback(() => void permissionState().then((p) => setStatus(p.blocking)), []);
  useEffect(() => {
    check();
    void getBlockingData().then(setData);
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => subscription.remove();
  }, [check]);

  const shown = list === 'night' && !separate ? 'focus' : list;
  const chosen = useMemo(() => new Set(data?.lists[shown] ?? []), [data, shown]);
  const apps = useMemo(() => (data?.apps ?? []).filter((a) => a.label.toLowerCase().includes(search.trim().toLowerCase())), [data, search]);

  const toggle = (name: string, on: boolean) => {
    if (!data) return;
    const next = on ? [...chosen, name] : [...chosen].filter((p) => p !== name);
    const lists = { ...data.lists, [shown]: next };
    // An app is either resting or allowed, never both.
    const others: BlockListName[] = on ? (shown === 'allowed' ? ['focus', 'night'] : ['allowed']) : [];
    for (const other of others) lists[other] = lists[other].filter((p) => p !== name);
    setData({ ...data, lists });
    void saveBlockList(shown, next);
    for (const other of others) void saveBlockList(other, lists[other]);
  };

  const missing: PermissionKind | null = status && !status.usageAccess ? 'usageAccess' : status && !status.overlay ? 'overlay' : null;

  return (
    <Screen back title={t('blocking.title')}>
      <AppText tone="muted">{t(shown === 'allowed' ? 'blocking.allowedHint' : 'blocking.intro')}</AppText>
      {missing ? <Banner message={t('blocking.offBanner')} onFix={() => setAsk(missing)} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label={t(separate ? 'blocking.focusList' : 'settings.blocking')} selected={shown === 'focus'} onPress={() => setList('focus')} />
        {separate ? <Chip label={t('blocking.nightList')} selected={shown === 'night'} onPress={() => setList('night')} /> : null}
        {isOn('SW-13') ? <Chip label={t('blocking.allowedApps')} selected={shown === 'allowed'} onPress={() => setList('allowed')} /> : null}
      </View>
      {isOn('SW-10') ? <Toggle label={t('blocking.sameList')} value={app.settings.same_block_list} onValueChange={(same_block_list) => { void updateSettings({ same_block_list }); if (!same_block_list && data && data.lists.night.length === 0) { setData({ ...data, lists: { ...data.lists, night: data.lists.focus } }); void saveBlockList('night', data.lists.focus); } }} /> : null}
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={t('blocking.search')}
        placeholderTextColor={colors.mutedText}
        accessibilityLabel={t('blocking.search')}
        style={[text.body, { color: colors.text, minHeight: minTouchSize, paddingHorizontal: spacing.lg, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <AppText variant="small" tone="muted">{t('blocking.count', { count: chosen.size })}</AppText>
      <Card style={{ paddingVertical: 4 }}>
        {data && apps.length === 0 ? <AppText tone="muted" style={{ paddingVertical: spacing.lg, textAlign: 'center' }}>{t('blocking.empty')}</AppText> : null}
        {apps.map((item) => (
          <View key={item.packageName} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60 }}>
            {item.icon ? (
              <Image source={{ uri: item.icon }} style={{ width: 36, height: 36 }} accessibilityIgnoresInvertColors />
            ) : (
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="apps-outline" size={20} color={colors.mutedText} />
              </View>
            )}
            <AppText style={{ flex: 1 }}>{item.label}</AppText>
            <Switch label={item.label} value={chosen.has(item.packageName)} onChange={(on) => toggle(item.packageName, on)} />
          </View>
        ))}
      </Card>
      <PermissionSheet kind={ask} onClose={() => { setAsk(null); check(); }} />
    </Screen>
  );
}
