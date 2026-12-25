import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { appStateChanged, init, tick } from '../services';
import { t } from '../text';
import { AppText } from '../ui/components';
import { DemoPanel } from '../ui/demo/DemoPanel';
import { useSnapshot } from '../ui/hooks/useApp';
import { Gate } from '../ui/shell/Gate';
import { PhoneFrame } from '../ui/shell/PhoneFrame';
import { ThemeProvider, themeColors } from '../ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Nunito_400Regular, Nunito_600SemiBold, Nunito_700Bold, Nunito_800ExtraBold, ...Ionicons.font });
  const [failed, setFailed] = useState(false);
  const snapshot = useSnapshot();
  const ready = snapshot !== null && (fontsLoaded || fontError !== null);

  useEffect(() => {
    init().catch((error: unknown) => {
      if (__DEV__) console.error(error);
      setFailed(true);
    });
  }, []);

  useEffect(() => {
    if (ready || failed) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready, failed]);

  useEffect(() => {
    // "inactive" (Control Centre, an incoming call banner) is not leaving the app.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void appStateChanged(true);
      else if (state === 'background') void appStateChanged(false);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void tick();
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const mode = snapshot?.focus ? 'day' : snapshot?.nightTime ? 'night' : 'day';

  return (
    <ThemeProvider mode={mode}>
      <StatusBar style={mode === 'night' ? 'light' : 'dark'} />
      <PhoneFrame>
        {ready && !failed ? (
          <>
            <Gate />
            <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: themeColors[mode].background } }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
              <Stack.Screen name="focus/running" options={{ gestureEnabled: false }} />
              <Stack.Screen name="night/running" options={{ gestureEnabled: false }} />
              <Stack.Screen name="alarm/ringing" options={{ gestureEnabled: false }} />
              <Stack.Screen name="alarm/mission" options={{ gestureEnabled: false }} />
            </Stack>
            <DemoPanel />
          </>
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: themeColors[mode].background }}>
            {failed ? <AppText style={{ textAlign: 'center' }}>{t('common.startFailed')}</AppText> : null}
          </View>
        )}
      </PhoneFrame>
    </ThemeProvider>
  );
}
