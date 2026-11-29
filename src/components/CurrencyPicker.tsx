import React from 'react';
import { ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Text, useTheme } from '../../components/Themed';
import { CurrencyCode, SUPPORTED_CURRENCIES } from '../types';
import { currencySymbol } from '../logic/formatters';

interface Props {
  value: CurrencyCode;
  onChange: (c: CurrencyCode) => void;
  disabled?: boolean;
}

export function CurrencyPicker({ value, onChange, disabled }: Props) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.row}>
      {SUPPORTED_CURRENCIES.map((c) => {
        const selected = c === value;
        return (
          <TouchableOpacity
            key={c}
            disabled={disabled}
            onPress={() => onChange(c)}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled }}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? colors.primary : colors.inputBg,
                borderColor: colors.cardBorder,
                opacity: disabled && !selected ? 0.4 : 1,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.text }]}>
              {currencySymbol(c)} {c}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginTop: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipText: { fontSize: 14, fontWeight: '600' },
});
