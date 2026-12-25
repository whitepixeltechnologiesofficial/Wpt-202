import React from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useFrame } from '../hooks/useFrame';

/** Phones: nothing. A wide web page: the preview is shown in a phone-sized frame. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { width, height, framed } = useFrame();
  if (!framed) return <View style={{ flex: 1 }}>{children}</View>;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DAD7CC' }}>
      <View style={{ width, height, borderRadius: 36, overflow: 'hidden', borderWidth: 8, borderColor: '#1E2430' }}>{children}</View>
    </View>
  );
}
