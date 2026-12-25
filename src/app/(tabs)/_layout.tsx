import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../text';
import type { TextKey } from '../../text/t';
import type { IconName } from '../../ui/components';
import { fontFamilies, useTheme } from '../../ui/theme';

const TABS: { name: string; key: TextKey; icon: IconName; active: IconName }[] = [
  { name: 'index', key: 'nav.home', icon: 'flower-outline', active: 'flower' },
  { name: 'history', key: 'nav.history', icon: 'calendar-outline', active: 'calendar' },
  { name: 'alarms', key: 'nav.alarms', icon: 'alarm-outline', active: 'alarm' },
  { name: 'settings', key: 'nav.settings', icon: 'settings-outline', active: 'settings' },
];

export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mutedText,
        tabBarStyle: { height: 74 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 8, backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 12, lineHeight: 18, fontFamily: fontFamilies.semiBold },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: t(tab.key),
            tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? tab.active : tab.icon} size={24} color={color as string} />,
          }}
        />
      ))}
    </Tabs>
  );
}
