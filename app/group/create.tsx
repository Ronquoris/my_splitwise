import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { Text, ThemedInput, ThemedButton, useTheme, Card } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useData } from '../../src/context/DataContext';
import { CurrencyPicker } from '../../src/components/CurrencyPicker';
import { CurrencyCode } from '../../src/types';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

interface PendingMember {
  id?: string; // set when the email belongs to a registered user
  name: string;
  email?: string;
  isGuest: boolean;
}

export default function CreateGroupScreen() {
  const { user } = useAuth();
  const { createGroup, findUserByEmail, defaultCurrency } = useData();
  const { colors } = useTheme();
  const router = useRouter();

  const [groupName, setGroupName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [members, setMembers] = useState<PendingMember[]>([]);
  const [inputMemberName, setInputMemberName] = useState('');
  const [inputMemberEmail, setInputMemberEmail] = useState('');
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleAddMember = async () => {
    if (!inputMemberName.trim()) {
      Alert.alert('Required', 'Please enter a name for the member.');
      return;
    }

    if (isGuestMode) {
      setMembers((prev) => [
        ...prev,
        { name: inputMemberName.trim(), isGuest: true },
      ]);
      setInputMemberName('');
      setInputMemberEmail('');
    } else {
      // Check if email is valid
      if (!inputMemberEmail.trim()) {
        Alert.alert('Email Required', 'Please enter an email, or toggle "Guest member" below.');
        return;
      }
      const cleanEmail = inputMemberEmail.trim().toLowerCase();
      if (cleanEmail === user?.email?.toLowerCase()) {
        Alert.alert('That is you', 'You are added to the group automatically.');
        return;
      }
      if (members.some((m) => m.email === cleanEmail)) {
        Alert.alert('Already added', 'This person is already in the list.');
        return;
      }
      const existingUser = await findUserByEmail(cleanEmail);
      setMembers((prev) => [
        ...prev,
        {
          id: existingUser?.id,
          name: existingUser?.name || inputMemberName.trim(),
          email: inputMemberEmail.trim().toLowerCase(),
          isGuest: false,
        },
      ]);
      setInputMemberName('');
      setInputMemberEmail('');
    }
  };

  const handleRemoveMember = (index: number) => {
    setMembers((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreate = async () => {
    if (!groupName.trim()) {
      Alert.alert('Required', 'Please give your group a name.');
      return;
    }

    setSubmitting(true);
    try {
      const newGroupId = await createGroup(groupName.trim(), members, currency);
      router.replace(`/group/${newGroupId}`);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.closeBtn, { backgroundColor: colors.neutralBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>New Group</Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Group Name Card */}
          <Card style={styles.card}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>GROUP NAME</Text>
            <ThemedInput
              placeholder="e.g. Goa Trip, Flat 301, Dinner Club"
              value={groupName}
              onChangeText={setGroupName}
              maxLength={60}
              autoFocus
            />
            <Text style={[styles.label, { color: colors.textSecondary, marginTop: 14 }]}>CURRENCY</Text>
            <CurrencyPicker value={currency} onChange={setCurrency} />
          </Card>

          {/* Add Members Card */}
          <Card style={styles.card}>
            <View style={styles.memberHeader}>
              <Text style={[styles.label, { color: colors.textSecondary, marginBottom: 0 }]}>
                ADD MEMBERS & GUESTS
              </Text>
              <TouchableOpacity
                onPress={() => setIsGuestMode(!isGuestMode)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.guestToggleText, { color: colors.primary }]}>
                  {isGuestMode ? 'Add by email' : 'Add guest (name-only)'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.addInputs}>
              <ThemedInput
                placeholder={isGuestMode ? 'Guest Name (e.g. Rahul)' : 'Member Name'}
                value={inputMemberName}
                onChangeText={setInputMemberName}
              />
              {!isGuestMode && (
                <ThemedInput
                  placeholder="Member Email"
                  value={inputMemberEmail}
                  onChangeText={setInputMemberEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              )}
              <ThemedButton
                size="sm"
                variant="outline"
                title={isGuestMode ? 'Add Guest' : 'Add Member'}
                onPress={handleAddMember}
              />
            </View>

            {/* Members List */}
            <View style={styles.membersList}>
              {/* Creator row */}
              <View style={[styles.memberItem, { borderBottomColor: colors.cardBorder }]}>
                <View style={styles.memberItemLeft}>
                  <View style={[styles.avatar, { backgroundColor: colors.neutralBg }]}>
                    <Text style={{ fontWeight: '700', color: colors.text }}>
                      {user?.name?.charAt(0).toUpperCase() || 'Y'}
                    </Text>
                  </View>
                  <Text style={[styles.memberName, { color: colors.text }]}>
                    {user?.name || 'You'} (You)
                  </Text>
                </View>
                <Text style={[styles.ownerTag, { color: colors.textSecondary }]}>Creator</Text>
              </View>

              {members.map((m, idx) => (
                <View
                  key={idx}
                  style={[styles.memberItem, { borderBottomColor: colors.cardBorder }]}
                >
                  <View style={styles.memberItemLeft}>
                    <View style={[styles.avatar, { backgroundColor: colors.neutralBg }]}>
                      <Text style={{ fontWeight: '700', color: colors.text }}>
                        {m.name.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View>
                      <Text style={[styles.memberName, { color: colors.text }]}>{m.name}</Text>
                      {m.isGuest ? (
                        <Text style={[styles.subMeta, { color: colors.textSecondary }]}>
                          Guest (No account needed)
                        </Text>
                      ) : (
                        <Text style={[styles.subMeta, { color: colors.textSecondary }]}>
                          {m.email}
                        </Text>
                      )}
                    </View>
                  </View>

                  <TouchableOpacity
                    onPress={() => handleRemoveMember(idx)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.owe} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </Card>

          <ThemedButton
            title={submitting ? 'Creating group...' : 'Create Group'}
            onPress={handleCreate}
            disabled={submitting}
            style={styles.createBtn}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  card: {
    padding: 16,
    marginBottom: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  memberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  guestToggleText: {
    fontSize: 13,
    fontWeight: '600',
  },
  addInputs: {
    gap: 10,
    marginBottom: 16,
  },
  membersList: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
  },
  memberItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 48,
  },
  memberItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
  },
  subMeta: {
    fontSize: 12,
  },
  ownerTag: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  createBtn: {
    marginTop: 8,
    minHeight: 52,
  },
});

