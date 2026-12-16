import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { hasNotificationExpired, notificationExpiresAt } from '@/lib/notificationExpiry';
import { Boundaries } from '@/services/boundaries';

const EXPIRY_TASK = 'claritard-dismiss-expired-notifications';

/**
 * Takes notifications whose `expiresAt` has passed out of the shade, such as yesterday's
 * check-up. Event and task reminders carry no expiry and stay.
 */
export async function dismissExpiredNotifications(now = Date.now()): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Boundaries?.sweepExpiredNotifications();
    const presented = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(presented
      .filter(notification => hasNotificationExpired(
        notificationExpiresAt(notification.request.content.data), now))
      .map(notification => Notifications.dismissNotificationAsync(notification.request.identifier)));
  } catch (cause) {
    console.error('Could not dismiss expired notifications:', cause instanceof Error ? cause : new Error(String(cause)));
  }
}

/*
 * Android runs this when a push arrives while the app is in the background, so each new
 * notification also clears the expired ones. Limitation: with the app fully closed Android may
 * not run it; then they are cleared the next time the app opens or comes to the front.
 */
if (Platform.OS !== 'web') {
  TaskManager.defineTask(EXPIRY_TASK, async () => {
    await dismissExpiredNotifications();
    return Notifications.BackgroundNotificationTaskResult.NoData;
  });
  void Notifications.registerTaskAsync(EXPIRY_TASK).catch(cause => {
    console.error('Could not register the expired notification task:', cause instanceof Error ? cause : new Error(String(cause)));
  });
}
