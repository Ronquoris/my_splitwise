import React from 'react';
import {
  Text as DefaultText,
  View as DefaultView,
  TextProps as RNTextProps,
  ViewProps as RNViewProps,
  TouchableOpacity,
  TouchableOpacityProps,
  TextInput as DefaultTextInput,
  TextInputProps,
  StyleSheet,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useColorScheme } from './useColorScheme';
import Colors from '@/constants/Colors';

export type ThemeMode = 'light' | 'dark';

export function useTheme() {
  const scheme = useColorScheme() ?? 'light';
  const colors = Colors[scheme];
  return { colors, isDark: scheme === 'dark', scheme };
}

type ThemeProps = {
  lightColor?: string;
  darkColor?: string;
};

export type TextProps = ThemeProps & RNTextProps;
export type ViewProps = ThemeProps & RNViewProps;

export function useThemeColor(
  props: { light?: string; dark?: string },
  colorName: keyof typeof Colors.light & keyof typeof Colors.dark
) {
  const theme = useColorScheme() ?? 'light';
  const colorFromProps = props[theme];

  if (colorFromProps) {
    return colorFromProps;
  } else {
    return Colors[theme][colorName];
  }
}

export function Text(props: TextProps) {
  const { style, lightColor, darkColor, ...otherProps } = props;
  const color = useThemeColor({ light: lightColor, dark: darkColor }, 'text');
  return <DefaultText style={[{ color }, style]} {...otherProps} />;
}

export function View(props: ViewProps) {
  const { style, lightColor, darkColor, ...otherProps } = props;
  const backgroundColor = useThemeColor({ light: lightColor, dark: darkColor }, 'background');
  return <DefaultView style={[{ backgroundColor }, style]} {...otherProps} />;
}

export function Card({ style, ...props }: ViewProps) {
  const { colors } = useTheme();
  return (
    <DefaultView
      style={[
        {
          backgroundColor: colors.card,
          borderColor: colors.cardBorder,
          borderWidth: 1,
          borderRadius: 16,
          padding: 16,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
          elevation: 2,
        },
        style,
      ]}
      {...props}
    />
  );
}

export interface ThemedButtonProps extends TouchableOpacityProps {
  title?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'success';
  size?: 'sm' | 'md' | 'lg';
  children?: React.ReactNode;
}

export function ThemedButton({
  title,
  variant = 'primary',
  size = 'md',
  style,
  children,
  disabled,
  ...props
}: ThemedButtonProps) {
  const { colors } = useTheme();

  let bg = colors.primary;
  let textColor = '#FFFFFF';
  let borderC = 'transparent';

  if (variant === 'secondary') {
    bg = colors.neutralBg;
    textColor = colors.text;
  } else if (variant === 'outline') {
    bg = 'transparent';
    textColor = colors.primary;
    borderC = colors.border;
  } else if (variant === 'danger') {
    bg = colors.owe;
    textColor = '#FFFFFF';
  } else if (variant === 'success') {
    bg = colors.owed;
    textColor = '#FFFFFF';
  }

  const paddingV = size === 'sm' ? 8 : size === 'lg' ? 16 : 12;
  const paddingH = size === 'sm' ? 12 : size === 'lg' ? 24 : 16;
  const minHeight = 44; // Accessible tap target

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={disabled}
      style={[
        {
          backgroundColor: bg,
          borderColor: borderC,
          borderWidth: variant === 'outline' ? 1 : 0,
          borderRadius: 12,
          paddingVertical: paddingV,
          paddingHorizontal: paddingH,
          minHeight,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: disabled ? 0.5 : 1,
          flexDirection: 'row',
        },
        style as ViewStyle,
      ]}
      {...props}
    >
      {title ? (
        <DefaultText style={{ color: textColor, fontWeight: '600', fontSize: size === 'sm' ? 14 : 16 }}>
          {title}
        </DefaultText>
      ) : (
        children
      )}
    </TouchableOpacity>
  );
}

export function ThemedInput({
  style,
  ...props
}: TextInputProps) {
  const { colors } = useTheme();
  return (
    <DefaultTextInput
      placeholderTextColor={colors.textSecondary}
      style={[
        {
          backgroundColor: colors.inputBg,
          borderColor: colors.cardBorder,
          borderWidth: 1,
          borderRadius: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
          color: colors.text,
          fontSize: 16,
          minHeight: 48,
        },
        style,
      ]}
      {...props}
    />
  );
}
