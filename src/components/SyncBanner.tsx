import React from 'react';
import { View, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text, useTheme } from '../../components/Themed';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';

/**
 * Status strip at the bottom of the screen (takes its own space, never covers content):
 *  - sync error (tap Retry / Dismiss)
 *  - offline, with how many changes are waiting to upload
 *  - demo mode (data stays on this device)
 */
export function SyncBanner() {
  const { user, isDemoMode } = useAuth();
  const { syncError, clearSyncError, isOnline, pendingWrites, refresh } = useData();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  if (!user) return null;

  let icon: keyof typeof Ionicons.glyphMap;
  let text: string;
  let tone: 'error' | 'warn' | 'info';
  let actions: React.ReactNode = null;

  if (syncError) {
    icon = 'alert-circle';
    tone = 'error';
    text = syncError;
    actions = (
      <>
        <TouchableOpacity onPress={() => refresh()} hitSlop={8} style={styles.action}>
          <Text style={styles.actionText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={clearSyncError} hitSlop={8} style={styles.action} accessibilityLabel="Dismiss">
          <Ionicons name="close" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </>
    );
  } else if (!isOnline) {
    icon = 'cloud-offline';
    tone = 'warn';
    text =
      pendingWrites > 0
        ? `You're offline. ${pendingWrites} change${pendingWrites === 1 ? '' : 's'} will sync when you're back online.`
        : "You're offline. Showing your last synced data.";
  } else if (isDemoMode) {
    icon = 'flask';
    tone = 'info';
    text = 'Demo mode: sample data on this device only. Nothing is shared.';
  } else {
    return null;
  }

  const bg = tone === 'error' ? colors.owe : tone === 'warn' ? '#B45309' : colors.primary;

  // A strip in normal layout flow at the very bottom of the screen, so it never covers buttons.
  return (
    <View
      style={[styles.banner, { backgroundColor: bg, paddingBottom: 8 + (Platform.OS === 'web' ? 0 : insets.bottom) }]}
      accessibilityRole="alert"
    >
      <Ionicons name={icon} size={18} color="#FFFFFF" />
      <Text style={styles.text} numberOfLines={3}>
        {text}
      </Text>
      {actions}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    paddingHorizontal: 14,
    width: '100%',
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  action: {
    paddingHorizontal: 6,
    minHeight: 32,
    justifyContent: 'center',
  },
  actionText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
});
