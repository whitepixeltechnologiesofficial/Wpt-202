/** The switch on its own, for rows that already have their own words. */
import React from 'react';
import { View } from 'react-native';
import { Toggle } from './Toggle';

export function Switch({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ width: 60 }}>
      <Toggle label={label} hideLabel value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  );
}
