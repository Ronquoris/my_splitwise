import React from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Text, useTheme, ThemedButton } from '../../components/Themed';
import { Ionicons } from '@expo/vector-icons';

export const LoadingState: React.FC<{ message?: string }> = ({ message = 'Loading...' }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.centerContainer}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.loadingText, { color: colors.textSecondary }]}>{message}</Text>
    </View>
  );
};

export const EmptyState: React.FC<{
  icon?: string;
  title: string;
  description: string;
  actionTitle?: string;
  onActionPress?: () => void;
}> = ({
  icon = 'file-tray-outline',
  title,
  description,
  actionTitle,
  onActionPress,
}) => {
  const { colors } = useTheme();
  return (
    <View style={styles.centerContainer}>
      <View style={[styles.iconWrapper, { backgroundColor: colors.neutralBg }]}>
        <Ionicons name={icon as any} size={40} color={colors.textSecondary} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{description}</Text>
      {actionTitle && onActionPress && (
        <ThemedButton
          title={actionTitle}
          onPress={onActionPress}
          style={styles.actionBtn}
        />
      )}
    </View>
  );
};

export const ErrorState: React.FC<{
  message?: string;
  onRetry?: () => void;
}> = ({ message = 'Something went wrong', onRetry }) => {
  const { colors } = useTheme();
  return (
    <View style={styles.centerContainer}>
      <Ionicons name="alert-circle-outline" size={48} color={colors.owe} />
      <Text style={[styles.title, { color: colors.text }]}>Oops!</Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>{message}</Text>
      {onRetry && (
        <ThemedButton title="Try Again" variant="outline" onPress={onRetry} style={styles.actionBtn} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    minHeight: 250,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  iconWrapper: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  actionBtn: {
    minWidth: 160,
  },
});

