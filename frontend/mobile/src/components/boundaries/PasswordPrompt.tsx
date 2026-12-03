import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/ui/AppButton';
import { AppPopup } from '@/components/ui/AppPopup';
import { AppText } from '@/components/ui/AppText';
import { BoundariesCountdown } from './BoundariesCountdown';
import { PasswordField } from './PasswordField';
import { usePasswordWait } from './usePasswordWait';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  placeholder: string;
  submitLabel: string;
  incorrectMessage: string;
  onCancel: () => void;
  verify: (password: string) => Promise<boolean>;
  /**
   * Wait ten seconds after the password before `onConfirmed`. Only for unlocking, where the wait
   * comes before any change and can still be backed out of; a loosening action applies at once.
   */
  waitFirst?: boolean;
  /** Runs once the password was right (and the wait, if any, has ended). */
  onConfirmed: (password: string) => Promise<void>;
}

/**
 * Asks for the unlock or master password before unlocking or a loosening action. Starts empty
 * each time it opens.
 */
export function PasswordPrompt(props: Props) {
  return props.visible ? <OpenPasswordPrompt {...props} /> : null;
}

function OpenPasswordPrompt({ title, message, placeholder, submitLabel, incorrectMessage, onCancel, verify, waitFirst = false, onConfirmed }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wait = usePasswordWait();

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirmed(password);
    } catch (cause) {
      console.error(`${title} failed:`, cause);
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (wait.waiting) return;
    if (!password) {
      setError('Enter the password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await verify(password))) setError(incorrectMessage);
      else if (waitFirst) wait.start(() => void confirm());
      else {
        setBusy(false);
        await confirm();
      }
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    wait.cancel();
    onCancel();
  };

  return (
    <AppPopup
      visible
      title={title}
      message={message}
      onClose={cancel}
      dismissOnBackdrop={!busy}
      footer={(
        <View style={styles.actions}>
          <AppButton style={styles.action} variant="secondary" label="Cancel" disabled={busy} onPress={cancel} />
          <AppButton
            style={styles.action}
            label={submitLabel}
            loading={busy}
            disabled={wait.waiting}
            onPress={() => void submit()}
          />
        </View>
      )}>
      <PasswordField
        value={password}
        onChangeText={setPassword}
        placeholder={placeholder}
        autoFocus
        editable={!wait.waiting}
        onSubmitEditing={() => void submit()}
      />
      {wait.waiting ? <BoundariesCountdown label="Applying in" seconds={wait.remaining} /> : null}
      {error ? <AppText variant="caption" color="danger">{error}</AppText> : null}
    </AppPopup>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
});
