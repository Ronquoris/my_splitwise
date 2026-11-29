import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { Alert } from '../../src/lib/dialogs';
import { Text, ThemedInput, ThemedButton, useTheme, Card } from '../../components/Themed';
import { useAuth } from '../../src/context/AuthContext';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

export default function LoginScreen() {
  const { colors, isDark } = useTheme();
  const { signIn, signInDemo, resetPassword, demoAvailable, error, clearError } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert('Required', 'Please enter your email and password.');
      return;
    }
    setSubmitting(true);
    clearError();
    try {
      await signIn(email.trim(), password.trim());
    } catch (err: any) {
      // Handled in context
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.trim()) {
      Alert.alert('Enter your email', 'Type the email you signed up with above, then tap "Forgot password?" again.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPassword(email.trim());
      Alert.alert(
        'Check your email',
        `If an account exists for ${email.trim()}, a password reset link is on its way. Check your spam folder too.`
      );
    } catch (err: any) {
      Alert.alert('Could not send reset email', err.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (demoEmail: string) => {
    setSubmitting(true);
    clearError();
    try {
      await signInDemo(demoEmail);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to sign in as demo user.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header Branding */}
          <View style={styles.brandContainer}>
            <View style={[styles.logoCircle, { backgroundColor: colors.primary }]}>
              <Ionicons name="pie-chart" size={36} color="#FFFFFF" />
            </View>
            <Text style={[styles.appName, { color: colors.text }]}>MySplitwise</Text>
            <Text style={[styles.appTagline, { color: colors.textSecondary }]}>
              Simple, private expense sharing for friends
            </Text>
          </View>

          {/* Login Card */}
          <Card style={styles.formCard}>
            <Text style={[styles.formTitle, { color: colors.text }]}>Welcome Back</Text>

            {error && (
              <View style={[styles.errorBanner, { backgroundColor: colors.oweBg }]}>
                <Ionicons name="alert-circle" size={18} color={colors.owe} />
                <Text style={[styles.errorText, { color: colors.owe }]}>{error}</Text>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>Email Address</Text>
              <ThemedInput
                placeholder="name@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.inputGroup}>
              <View style={styles.passwordLabelRow}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary, marginBottom: 0 }]}>Password</Text>
                <TouchableOpacity onPress={handleForgotPassword} disabled={submitting} hitSlop={8}>
                  <Text style={[styles.forgotLink, { color: colors.primary }]}>Forgot password?</Text>
                </TouchableOpacity>
              </View>
              <ThemedInput
                placeholder="••••••••"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                onSubmitEditing={handleLogin}
                returnKeyType="go"
              />
            </View>

            <ThemedButton
              title={submitting ? 'Please wait...' : 'Sign In'}
              onPress={handleLogin}
              disabled={submitting}
              style={styles.submitBtn}
            />

            {/* Quick Demo (only in builds without Firebase keys) */}
            {demoAvailable && (
            <View style={[styles.demoSection, { borderTopColor: colors.cardBorder }]}>
              <Text style={[styles.demoTitle, { color: colors.textSecondary }]}>
                Instant One-Tap Demo Login:
              </Text>
              <View style={styles.demoPills}>
                <TouchableOpacity
                  style={[styles.demoPill, { backgroundColor: colors.primary }]}
                  onPress={() => handleQuickDemo('alex@test.com')}
                >
                  <Text style={[styles.demoPillText, { color: '#FFFFFF' }]}>Alex (You are owed)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.demoPill, { backgroundColor: colors.neutralBg }]}
                  onPress={() => handleQuickDemo('rahul@test.com')}
                >
                  <Text style={[styles.demoPillText, { color: colors.text }]}>Rahul (You owe)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.demoPill, { backgroundColor: colors.neutralBg }]}
                  onPress={() => handleQuickDemo('sarah@test.com')}
                >
                  <Text style={[styles.demoPillText, { color: colors.text }]}>Sarah</Text>
                </TouchableOpacity>
              </View>
            </View>
            )}
          </Card>

          {/* Switch to Register */}
          <View style={styles.footerRow}>
            <Text style={{ color: colors.textSecondary }}>Don't have an account? </Text>
            <TouchableOpacity onPress={() => router.push('/(auth)/register')}>
              <Text style={[styles.signupLink, { color: colors.primary }]}>Sign Up</Text>
            </TouchableOpacity>
          </View>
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
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: 28,
  },
  logoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  appTagline: {
    fontSize: 14,
    marginTop: 4,
  },
  formCard: {
    padding: 24,
    marginBottom: 20,
  },
  formTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  submitBtn: {
    marginTop: 8,
  },
  passwordLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  forgotLink: {
    fontSize: 13,
    fontWeight: '600',
  },
  demoSection: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  demoTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  demoPills: {
    flexDirection: 'column',
    gap: 8,
  },
  demoPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  demoPillText: {
    fontSize: 14,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  signupLink: {
    fontWeight: '700',
  },
});
