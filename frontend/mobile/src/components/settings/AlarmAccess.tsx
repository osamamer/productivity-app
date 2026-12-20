import { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { getPermissionsAsync } from 'expo-notifications';
import { deviceAlarms } from '../../../modules/claritard-alarms';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { useAppPopup } from '@/providers/PopupProvider';

export function AlarmAccess() {
  const [access, setAccess] = useState<string>();
  const { showError } = useAppPopup();
  useEffect(() => {
    const native = deviceAlarms;
    if (!native) return;
    const check = () => void getPermissionsAsync().then(result =>
      setAccess(result.granted ? native.access() : 'notifications')).catch(console.error);
    check();
    const listener = AppState.addEventListener('change', check);
    return () => listener.remove();
  }, []);
  if (!deviceAlarms || !access) return null;
  async function settings() {
    try {
      if (access === 'notifications') await Linking.openSettings();
      else deviceAlarms?.settings();
    } catch {
      void showError('Open Android Settings', 'Allow notifications, alarms and full-screen alerts for Claritard.');
    }
  }
  return <Card>
    <AppText variant="heading">Alarms</AppText>
    <AppText color="muted">Set alarms on the web or desktop. They ring here even while this app is closed, and offline once they arrived.</AppText>
    {access === 'ready' ? <AppText>Alarm access enabled</AppText> :
      <AppButton label={access === 'exact' ? 'Allow alarms and reminders' :
        access === 'screen' ? 'Allow full-screen alerts' : 'Allow notifications'} onPress={() => void settings()} />}
  </Card>;
}
