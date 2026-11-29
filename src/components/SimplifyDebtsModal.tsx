import React from 'react';
import { View, StyleSheet, Modal, ScrollView, TouchableOpacity } from 'react-native';
import { Text, Card, useTheme, ThemedButton } from '../../components/Themed';
import { PairwiseDebt } from '../types';
import { formatCurrency } from '../logic/formatters';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

interface SimplifyDebtsModalProps {
  visible: boolean;
  onClose: () => void;
  groupId?: string;
  groupName?: string;
  simplifiedDebts: PairwiseDebt[];
}

export const SimplifyDebtsModal: React.FC<SimplifyDebtsModalProps> = ({
  visible,
  onClose,
  groupId,
  groupName,
  simplifiedDebts,
}) => {
  const { colors, isDark } = useTheme();
  const router = useRouter();

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: colors.text }]}>Simplify Debts</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {groupName ? `For ${groupName}` : 'Optimal repayment plan'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.neutralBg }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Explanation Banner */}
          <View style={[styles.banner, { backgroundColor: isDark ? '#1E293B' : '#EFF6FF' }]}>
            <Ionicons name="sparkles" size={18} color={colors.primary} />
            <Text style={[styles.bannerText, { color: colors.text }]}>
              Circular and multi-party debts are mathematically eliminated into the absolute minimum
              transfers.
            </Text>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 24 }}>
            {simplifiedDebts.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="checkmark-done-circle" size={48} color={colors.owed} />
                <Text style={[styles.emptyText, { color: colors.text }]}>All Debts Settled!</Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  Nobody owes anything in this group.
                </Text>
              </View>
            ) : (
              simplifiedDebts.map((debt, index) => (
                <Card key={index} style={styles.debtCard}>
                  <View style={styles.transferRow}>
                    <View style={styles.partyBox}>
                      <Text style={[styles.roleLabel, { color: colors.owe }]}>PAYS</Text>
                      <Text style={[styles.partyName, { color: colors.text }]} numberOfLines={1}>
                        {debt.fromName}
                      </Text>
                    </View>

                    <View style={styles.arrowBox}>
                      <Text style={[styles.amountText, { color: colors.text }]}>
                        {formatCurrency(debt.amount, debt.currency)}
                      </Text>
                      <Ionicons name="arrow-forward" size={18} color={colors.primary} />
                    </View>

                    <View style={styles.partyBox}>
                      <Text style={[styles.roleLabel, { color: colors.owed }]}>RECEIVES</Text>
                      <Text style={[styles.partyName, { color: colors.text }]} numberOfLines={1}>
                        {debt.toName}
                      </Text>
                    </View>
                  </View>

                  <ThemedButton
                    size="sm"
                    variant="outline"
                    style={styles.settleBtn}
                    onPress={() => {
                      onClose();
                      router.push({
                        pathname: '/settle/[id]',
                        params: {
                          id: debt.from,
                          name: debt.fromName,
                          toId: debt.to,
                          toName: debt.toName,
                          amount: debt.amount,
                          groupId: debt.groupId || groupId || '',
                          currency: debt.currency || '',
                        },
                      });
                    }}
                  >
                    <Ionicons name="cash-outline" size={16} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '600', marginLeft: 6 }}>
                      Record Settlement
                    </Text>
                  </ThemedButton>
                </Card>
              ))
            )}
          </ScrollView>

          {/* Footer close */}
          <ThemedButton title="Done" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '85%',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  bannerText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  scroll: {
    maxHeight: 380,
    marginBottom: 16,
  },
  debtCard: {
    padding: 14,
    marginBottom: 12,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  partyBox: {
    flex: 1,
  },
  roleLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  partyName: {
    fontSize: 15,
    fontWeight: '600',
  },
  arrowBox: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  amountText: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  settleBtn: {
    minHeight: 38,
    paddingVertical: 8,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 14,
  },
});

