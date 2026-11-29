import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform } from 'react-native';
import { Text, ThemedInput, ThemedButton, useTheme, Card } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { CurrencyPicker } from '../../src/components/CurrencyPicker';
import { Alert, confirmAsync } from '../../src/lib/dialogs';
import { CurrencyCode, DEFAULT_CURRENCY } from '../../src/types';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function EditGroupScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { user } = useAuth();
  const { groups, expenses, settlements, updateGroup, deleteGroup, leaveGroup } = useData();
  const { colors } = useTheme();
  const router = useRouter();

  const group = groups.find((g) => g.id === groupId);
  const [name, setName] = useState(group?.name || '');
  const [currency, setCurrency] = useState<CurrencyCode>(group?.currency || DEFAULT_CURRENCY);
  const [busy, setBusy] = useState(false);

  if (!group) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={{ color: colors.text, fontSize: 16 }}>This group no longer exists.</Text>
          <ThemedButton title="Go Back" onPress={() => router.back()} style={{ marginTop: 16 }} />
        </View>
      </SafeAreaView>
    );
  }

  const isCreator = group.createdBy === user?.id;
  const hasHistory =
    expenses.some((e) => e.groupId === group.id) || settlements.some((s) => s.groupId === group.id);
  const expenseCount = expenses.filter((e) => e.groupId === group.id).length;

  const run = async (fn: () => Promise<void>, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      after?.();
    } catch (err: any) {
      Alert.alert('Not possible', err.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = () =>
    run(
      () => updateGroup(group.id, { name, currency }),
      () => router.back()
    );

  const handleLeave = async () => {
    if (!(await confirmAsync('Leave group?', `You will no longer see "${group.name}" or its expenses.`, 'Leave', true))) return;
    run(
      () => leaveGroup(group.id),
      () => router.replace('/(tabs)/groups')
    );
  };

  const handleDelete = async () => {
    const ok = await confirmAsync(
      'Delete group permanently?',
      `"${group.name}" and its ${expenseCount} expense${expenseCount === 1 ? '' : 's'} and all payments will be deleted for everyone. This cannot be undone.`,
      'Delete',
      true
    );
    if (!ok) return;
    run(
      () => deleteGroup(group.id),
      () => router.replace('/(tabs)/groups')
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.closeBtn, { backgroundColor: colors.neutralBg }]}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Group settings</Text>
            <View style={{ width: 40 }} />
          </View>

          <Card style={styles.card}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>GROUP NAME</Text>
            <ThemedInput value={name} onChangeText={setName} maxLength={60} placeholder="Group name" />

            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 16 }]}>CURRENCY</Text>
            <CurrencyPicker value={currency} onChange={setCurrency} disabled={hasHistory} />
            {hasHistory && (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                The currency is locked because this group already has expenses or payments.
              </Text>
            )}

            <ThemedButton
              title={busy ? 'Saving...' : 'Save changes'}
              onPress={handleSave}
              disabled={busy || !name.trim()}
              style={{ marginTop: 18 }}
            />
          </Card>

          <Card style={styles.card}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>DANGER ZONE</Text>
            <ThemedButton
              variant="outline"
              onPress={handleLeave}
              disabled={busy}
              style={styles.dangerBtn}
            >
              <Ionicons name="exit-outline" size={18} color={colors.owe} />
              <Text style={[styles.dangerText, { color: colors.owe }]}>Leave group</Text>
            </ThemedButton>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              You can leave once you are settled up in this group.
            </Text>

            {isCreator && (
              <>
                <ThemedButton variant="danger" onPress={handleDelete} disabled={busy} style={[styles.dangerBtn, { marginTop: 16 }]}>
                  <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
                  <Text style={[styles.dangerText, { color: '#FFFFFF' }]}>Delete group</Text>
                </ThemedButton>
                <Text style={[styles.hint, { color: colors.textSecondary }]}>
                  Only you (the creator) can delete this group. It is removed for every member.
                </Text>
              </>
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  closeBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  card: { padding: 16, marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8 },
  hint: { fontSize: 12, marginTop: 6, lineHeight: 17 },
  dangerBtn: { flexDirection: 'row', gap: 8, minHeight: 48 },
  dangerText: { fontWeight: '700', fontSize: 15 },
});
