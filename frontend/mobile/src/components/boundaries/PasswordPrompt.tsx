import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppPopup } from '@/components/ui/AppPopup';
import { AppText } from '@/components/ui/AppText';
import { PasswordField } from './PasswordField';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  placeholder: string;
  submitLabel: string;
  incorrectMessage: string;
  onCancel: () => void;
  verify: (password: string) => Promise<boolean>;
  /** Runs once the password was right. */
  onConfirmed: (password: string) => Promise<void>;
}

/**
 * Asks for the unlock or master password before a loosening action, then does it at once.
 * Starts empty each time it opens.
 */
export function PasswordPrompt(props: Props) {
  return props.visible ? <OpenPasswordPrompt {...props} /> : null;
}

function OpenPasswordPrompt({ title, message, placeholder, submitLabel, incorrectMessage, onCancel, verify, onConfirmed }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!password) {
      setError('Enter the password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (await verify(password)) await onConfirmed(password);
      else setError(incorrectMessage);
    } catch (cause) {
      console.error(`${title} failed:`, cause);
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppPopup
      visible
      title={title}
      message={message}
      onClose={onCancel}
      dismissOnBackdrop={!busy}
      footer={(
        <View style={styles.actions}>
          <AppButton style={styles.action} variant="secondary" label="Cancel" disabled={busy} onPress={onCancel} />
          <AppButton
            style={styles.action}
            label={submitLabel}
            loading={busy}
            onPress={() => void submit()}
          />
        </View>
      )}>
      <PasswordField
        value={password}
        onChangeText={setPassword}
        placeholder={placeholder}
        autoFocus
        onSubmitEditing={() => void submit()}
      />
      {error ? <AppText variant="caption" color="danger">{error}</AppText> : null}
    </AppPopup>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
