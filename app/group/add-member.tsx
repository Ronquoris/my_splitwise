import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { Text, ThemedInput, ThemedButton, useTheme, Card } from '../../components/Themed';
import { useData } from '../../src/context/DataContext';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function AddMemberScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { addGroupMember, findUserByEmail } = useData();
  const { colors } = useTheme();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [isGuest, setIsGuest] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = async () => {
    if (!groupId) {
      Alert.alert('Error', 'Missing group ID.');
      return;
    }
    if (!name.trim()) {
      Alert.alert('Required', 'Please enter a name.');
      return;
    }

    setSubmitting(true);
    try {
      if (isGuest) {
        await addGroupMember(groupId, {
          name: name.trim(),
          isGuest: true,
        });
      } else {
        if (!email.trim()) {
          Alert.alert('Email Required', 'Please enter an email, or toggle "Guest member" below.');
          setSubmitting(false);
          return;
        }
        const existingUser = await findUserByEmail(email.trim());
        await addGroupMember(groupId, {
          id: existingUser?.id,
          name: existingUser?.name || name.trim(),
          email: email.trim().toLowerCase(),
          isGuest: false,
        });
      }
      router.back();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to add member.');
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
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={[styles.closeBtn, { backgroundColor: colors.neutralBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Add Group Member</Text>
            <View style={{ width: 40 }} />
          </View>

          <Card style={styles.formCard}>
            <View style={styles.toggleRow}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                {isGuest ? 'GUEST MEMBER (NAME-ONLY)' : 'REGISTERED USER / EMAIL'}
              </Text>
              <TouchableOpacity
                onPress={() => setIsGuest(!isGuest)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.toggleText, { color: colors.primary }]}>
                  {isGuest ? 'Add via email instead' : 'Add as guest instead'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Name</Text>
              <ThemedInput
                placeholder="e.g. Rahul, Priya, Alex"
                value={name}
                onChangeText={setName}
                autoFocus
              />
            </View>

            {!isGuest && (
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                  Email Address
                </Text>
                <ThemedInput
                  placeholder="name@example.com"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
            )}

            <ThemedButton
              title={submitting ? 'Adding...' : isGuest ? 'Add Guest Member' : 'Add Member'}
              onPress={handleAdd}
              disabled={submitting}
              style={{ marginTop: 8 }}
            />
          </Card>
        </View>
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
  content: {
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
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
  formCard: {
    padding: 20,
    gap: 14,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});

