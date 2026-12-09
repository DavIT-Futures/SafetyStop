import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors } from '@/theme';

import { tr } from '@/i18n';

type Props = {
  visible: boolean;
  onSubmit: (pin: string | null) => void;
};

/** Asks for the PIN that the dive computer shows on its screen while pairing. */
export function PinPrompt({ visible, onSubmit }: Props) {
  const [pin, setPin] = useState('');

  const finish = (value: string | null) => {
    setPin('');
    onSubmit(value);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => finish(null)}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{tr('PIN z komputera')}</Text>
          <Text style={styles.hint}>{tr('Komputer nurkowy wyświetla 6 cyfr. Wpisz je tutaj.')}</Text>
          <TextInput
            style={styles.input}
            value={pin}
            onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
            placeholder="000000"
            placeholderTextColor={colors.muted}
          />
          <View style={styles.row}>
            <Pressable style={[styles.button, styles.secondary]} onPress={() => finish(null)}>
              <Text style={styles.secondaryText}>{tr('Anuluj')}</Text>
            </Pressable>
            <Pressable
              style={[styles.button, pin.length === 0 && styles.disabled]}
              disabled={pin.length === 0}
              onPress={() => finish(pin)}
            >
              <Text style={styles.buttonText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,10,20,0.6)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: colors.surface, borderRadius: 16, padding: 20, gap: 12 },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 15 },
  input: {
    color: colors.text,
    fontSize: 32,
    letterSpacing: 8,
    textAlign: 'center',
    borderBottomWidth: 2,
    borderColor: colors.accent,
    paddingVertical: 8,
  },
  row: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end' },
  button: { backgroundColor: colors.accent, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 20 },
  buttonText: { color: colors.onAccent, fontWeight: '700', fontSize: 16 },
  secondary: { backgroundColor: 'transparent' },
  secondaryText: { color: colors.muted, fontSize: 16 },
  disabled: { opacity: 0.4 },
});
