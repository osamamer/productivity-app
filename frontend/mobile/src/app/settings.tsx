import { AlarmAccess } from '@/components/settings/AlarmAccess';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppCheckbox } from '@/components/ui/AppCheckbox';
import { AppButton } from '@/components/ui/AppButton';
import { AppInput } from '@/components/ui/AppInput';
import { AppPopup } from '@/components/ui/AppPopup';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { TimePicker } from '@/components/tasks/TaskScheduleField';
import { DefaultTaskTimeRow } from '@/components/settings/DefaultTaskTimeRow';
import { Screen } from '@/components/ui/Screen';
import { SilentPressable } from '@/components/ui/SilentPressable';
import { useAsyncData } from '@/hooks/useAsyncData';
import { reportError } from '@/lib/errors';
import { useAuth } from '@/providers/AuthProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useAppPopup } from '@/providers/PopupProvider';
import { accentOptions, useAppTheme } from '@/providers/ThemeProvider';
import { api } from '@/services/api';

const DEFAULT_CHECKUP_INTERVAL_MINUTES = 180;
const DEFAULT_CHECKUP_START_TIME = '09:00';
const checkupIntervalOptions = [
  { value: 60, label: '1h' },
  { value: 120, label: '2h' },
  { value: 180, label: '3h' },
  { value: 240, label: '4h' },
  { value: 360, label: '6h' },
  { value: 720, label: '12h' },
];

function dateFromTime(value: string): Date {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  const date = new Date();
  date.setHours(match ? Number(match[1]) : 9, match ? Number(match[2]) : 0, 0, 0);
  return date;
}

function timeFromDate(value: Date): string {
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}

function startMinute(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
}

function checkupTimesPerDay(intervalMinutes: number, startTime: string): number {
  const firstCheckupMinute = startMinute(startTime);
  if (firstCheckupMinute === null) return 1;
  return Math.min(24, Math.floor((24 * 60 - firstCheckupMinute) / intervalMinutes) + 1);
}

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const {
    showCompletedTasks,
    setShowCompletedTasks,
    hideTodayCompletedTasks,
    setHideTodayCompletedTasks,
    showClosedMentalThreads,
    setShowClosedMentalThreads,
    showTodaySnapshot,
    setShowTodaySnapshot,
    showTodayEvents,
    setShowTodayEvents,
    homeDisplayPreferencesReady,
    homeDayEndHour,
    homeDayEndHourReady,
    setHomeDayEndHour,
    defaultTaskTime,
    setDefaultTaskTime,
    soundEffectsEnabled,
    setSoundEffectsEnabled,
  } = usePreferences();
  const { confirm, showError } = useAppPopup();
  const { colors, mode, accent, setMode, setAccent } = useAppTheme();
  const resource = useAsyncData(() => api.preferences.get(), 'preferences');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [checkupIntervalMinutes, setCheckupIntervalMinutes] = useState(DEFAULT_CHECKUP_INTERVAL_MINUTES);
  const [checkupStartTime, setCheckupStartTime] = useState(DEFAULT_CHECKUP_START_TIME);
  const [checkupScheduleEdited, setCheckupScheduleEdited] = useState(false);
  const [checkupScheduleSaved, setCheckupScheduleSaved] = useState(false);
  const [checkupTimePickerOpen, setCheckupTimePickerOpen] = useState(false);
  const [checkupTimeDraft, setCheckupTimeDraft] = useState(() => dateFromTime(DEFAULT_CHECKUP_START_TIME));
  const [checkupScheduleSaving, setCheckupScheduleSaving] = useState(false);

  const persistedCheckupIntervalMinutes = resource.data?.checkupIntervalMinutes || DEFAULT_CHECKUP_INTERVAL_MINUTES;
  const persistedCheckupStartTime = resource.data?.checkupStartTime?.slice(0, 5) || DEFAULT_CHECKUP_START_TIME;
  const displayedCheckupIntervalMinutes = checkupScheduleEdited ? checkupIntervalMinutes : persistedCheckupIntervalMinutes;
  const displayedCheckupStartTime = checkupScheduleEdited ? checkupStartTime : persistedCheckupStartTime;
  const checkupScheduleVisible = resource.data !== null && resource.data.checkupNotificationsEnabled !== false;

  async function updatePreference(
    key: 'includeUnloggedNumericDaysAsZero' | 'checkupNotificationsEnabled' | 'repeatCheckupNotificationsEnabled'
      | 'autoDeleteLeftoverDailyTasks' | 'recordNoForMissedTasks',
    value: boolean,
  ) {
    if (!resource.data) return;
    const previous = resource.data;
    resource.setData({ ...previous, [key]: value });
    try {
      const updated = await api.preferences.update({ [key]: value });
      resource.setData(updated);
    }
    catch (cause) { resource.setData(previous); void showError('Could not save setting', reportError('Could not save setting', cause)); }
  }

  async function saveCheckupSchedule() {
    if (!resource.data) return;
    const firstCheckupMinute = startMinute(displayedCheckupStartTime);
    if (firstCheckupMinute === null) {
      void showError('Invalid schedule', 'Choose a valid starting time.');
      return;
    }

    const previous = resource.data;
    setCheckupScheduleSaving(true);
    resource.setData({
      ...previous,
      checkupIntervalMinutes: displayedCheckupIntervalMinutes,
      checkupStartTime: displayedCheckupStartTime,
      checkupTimesPerDay: checkupTimesPerDay(displayedCheckupIntervalMinutes, displayedCheckupStartTime),
      checkupTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    try {
      const updated = await api.preferences.update({
        checkupIntervalMinutes: displayedCheckupIntervalMinutes,
        checkupStartTime: displayedCheckupStartTime,
        checkupTimesPerDay: checkupTimesPerDay(displayedCheckupIntervalMinutes, displayedCheckupStartTime),
        checkupTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      resource.setData(updated);
      setCheckupIntervalMinutes(updated.checkupIntervalMinutes);
      setCheckupStartTime(updated.checkupStartTime.slice(0, 5));
      setCheckupScheduleEdited(false);
      setCheckupScheduleSaved(true);
    } catch (cause) {
      resource.setData(previous);
      setCheckupScheduleSaved(false);
      void showError('Could not save schedule', reportError('Could not save check-up schedule', cause));
    } finally {
      setCheckupScheduleSaving(false);
    }
  }

  function openCheckupTimePicker() {
    setCheckupTimeDraft(dateFromTime(displayedCheckupStartTime));
    setCheckupTimePickerOpen(true);
  }

  async function changePassword() {
    if (!currentPassword || !newPassword) return setPasswordMessage('Fill in both password fields.');
    if (newPassword !== confirmPassword) return setPasswordMessage('New password and confirmation do not match.');
    setPasswordSaving(true); setPasswordMessage(null);
    try {
      await api.account.changePassword(currentPassword, newPassword);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordMessage('Password updated.');
    } catch (cause) { setPasswordMessage(reportError('Could not update password', cause)); }
    finally { setPasswordSaving(false); }
  }

  function closePasswordChange() {
    setChangePasswordOpen(false);
    setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setPasswordMessage(null);
  }

  const displayName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || user?.username || 'Account';
  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || user?.username?.[0]?.toUpperCase() || '?';

  async function signOut() {
    if (await confirm('Sign out?', 'You can sign back in at any time.', 'Sign out')) await logout();
  }

  function saveCompletedTaskSetting(save: Promise<void>) {
    void save.catch(cause => {
      void showError('Could not save setting', reportError('Could not save completed task setting', cause));
    });
  }

  return (
    <Screen back>
      <Card style={styles.section}>
        <View style={styles.sectionHeading}><Ionicons name="color-palette-outline" size={20} color={colors.textMuted} /><AppText variant="heading">Appearance</AppText></View>
        <AppText variant="label">Theme</AppText>
        <ChoiceChips value={mode} onChange={setMode} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <AppText variant="label">Accent</AppText>
        <View style={styles.accents}>
          {accentOptions.map(option => (
            <SilentPressable
              key={option.value}
              onPress={() => setAccent(option.value)}
              style={[styles.swatchWrap, {
                backgroundColor: 'transparent',
                borderColor: accent === option.value ? colors.accent : colors.border,
              }]}
            >
              <View style={[styles.swatch, { backgroundColor: option.color }]} />
              <AppText variant="caption">{option.label}</AppText>
            </SilentPressable>
          ))}
        </View>
      </Card>

      <Card style={styles.section}>
        <View style={styles.sectionHeading}><Ionicons name="options-outline" size={20} color={colors.textMuted} /><AppText variant="heading">Behavior</AppText></View>
        <SettingRow label="Play sound effects" detail="Use short musical cues for completions, events, ratings, and mental threads." value={soundEffectsEnabled} onChange={setSoundEffectsEnabled} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Count unlogged days as zero" detail="Include empty days when calculating numeric averages." value={resource.data?.includeUnloggedNumericDaysAsZero ?? false} disabled={!resource.data} onChange={value => void updatePreference('includeUnloggedNumericDaysAsZero', value)} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Hide completed tasks" detail="Hide completed tasks on the Tasks page. Calendar uses its own status filter." value={!showCompletedTasks} onChange={value => saveCompletedTaskSetting(setShowCompletedTasks(!value))} />
        {!showCompletedTasks && (
          <>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <SettingRow label="Hide today’s completed tasks in Home page" detail="Also hide completed tasks scheduled for today from the Home page." value={hideTodayCompletedTasks} onChange={value => saveCompletedTaskSetting(setHideTodayCompletedTasks(value))} />
          </>
        )}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Delete missed daily tasks" detail="Once a day is over, remove its unfinished daily repeating tasks, older leftovers included." value={resource.data?.autoDeleteLeftoverDailyTasks ?? false} disabled={!resource.data} onChange={value => void updatePreference('autoDeleteLeftoverDailyTasks', value)} />
        {resource.data?.autoDeleteLeftoverDailyTasks && <SettingRow label="Record No for missed daily tasks" detail="When a missed daily task is removed, its linked stats get a No for that day if nothing was logged. Off leaves the day empty." value={resource.data.recordNoForMissedTasks ?? false} onChange={value => void updatePreference('recordNoForMissedTasks', value)} />}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Show closed threads" detail="Keep closed threads visible in the mental threads list." value={showClosedMentalThreads} onChange={setShowClosedMentalThreads} />
      </Card>

      <Card style={styles.section}>
        <View style={styles.sectionHeading}><Ionicons name="home-outline" size={20} color={colors.textMuted} /><AppText variant="heading">Home screen</AppText></View>
        <AppText variant="label">When does the day end?</AppText>
        {homeDayEndHourReady && (
          <ChoiceChips
            value={homeDayEndHour}
            onChange={value => void setHomeDayEndHour(value).catch(cause => {
              void showError('Could not save setting', reportError('Could not save day end time', cause));
            })}
            options={[
              { value: 0, label: 'Midnight' },
              { value: 1, label: '1 AM' },
              { value: 2, label: '2 AM' },
              { value: 3, label: '3 AM' },
              { value: 4, label: '4 AM' },
              { value: 5, label: '5 AM' },
            ]}
          />
        )}
        <AppText variant="caption" color="muted">Home and Tasks keep the previous date active until this hour.</AppText>
        {homeDayEndHourReady && (
          <DefaultTaskTimeRow
            value={defaultTaskTime}
            onChange={value => void setDefaultTaskTime(value).catch(cause => {
              void showError('Could not save setting', reportError('Could not save default task time', cause));
            })}
          />
        )}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Show mental state" detail="Display your current mental state on Today." value={showTodaySnapshot} disabled={!homeDisplayPreferencesReady} onChange={setShowTodaySnapshot} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingRow label="Show today’s events" detail="Display the scheduled events card on Today." value={showTodayEvents} disabled={!homeDisplayPreferencesReady} onChange={setShowTodayEvents} />
      </Card>

      <AlarmAccess />

      <Card style={styles.section}>
        <View style={styles.sectionHeading}><Ionicons name="time-outline" size={20} color={colors.textMuted} /><AppText variant="heading">Mental state check-ups</AppText></View>
        <SettingRow label="Send check-up notifications" detail="Get reminders to pause and record how you are doing." value={resource.data?.checkupNotificationsEnabled ?? true} disabled={!resource.data} onChange={value => void updatePreference('checkupNotificationsEnabled', value)} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {checkupScheduleVisible && (
          <>
            <SettingRow label="Keep reminding until check-in" detail="If you do not check in, remind you again every 30 minutes." value={resource.data?.repeatCheckupNotificationsEnabled ?? true} disabled={!resource.data} onChange={value => void updatePreference('repeatCheckupNotificationsEnabled', value)} />
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <AppText variant="label">Repeat every</AppText>
            <ChoiceChips value={displayedCheckupIntervalMinutes} onChange={value => { setCheckupIntervalMinutes(value); setCheckupScheduleEdited(true); setCheckupScheduleSaved(false); }} options={checkupIntervalOptions} />
            <AppText variant="label">Starting time</AppText>
            <SilentPressable
              accessibilityRole="button"
              accessibilityLabel={`Check-up starting time: ${displayedCheckupStartTime}`}
              onPress={() => { openCheckupTimePicker(); setCheckupScheduleSaved(false); }}
              style={({ pressed }) => [styles.timeField, { borderColor: colors.border, backgroundColor: colors.background }, pressed && { opacity: 0.72 }]}
            >
              <Ionicons name="time-outline" size={19} color={colors.accent} />
              <AppText variant="label" style={styles.grow}>{displayedCheckupStartTime}</AppText>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </SilentPressable>
            <AppText variant="caption" color="muted">Notifications start at this time and repeat at this interval until the daily schedule ends.</AppText>
            <AppButton label="Save check-up schedule" variant="secondary" loading={checkupScheduleSaving} onPress={() => void saveCheckupSchedule()} />
            {checkupScheduleSaved && <AppText variant="label" color="success">Check-up schedule saved.</AppText>}
            <AppPopup
              visible={checkupTimePickerOpen}
              title="Starting time"
              showIcon={false}
              onClose={() => setCheckupTimePickerOpen(false)}
              dismissOnBackdrop={false}
              footer={(
                <View style={styles.popupActions}>
                  <AppButton style={styles.popupAction} variant="secondary" label="Cancel" onPress={() => setCheckupTimePickerOpen(false)} />
                  <AppButton style={styles.popupAction} label="Done" onPress={() => { setCheckupStartTime(timeFromDate(checkupTimeDraft)); setCheckupScheduleEdited(true); setCheckupScheduleSaved(false); setCheckupTimePickerOpen(false); }} />
                </View>
              )}
            >
              <TimePicker key={String(checkupTimePickerOpen)} value={checkupTimeDraft} onChange={setCheckupTimeDraft} />
            </AppPopup>
          </>
        )}
      </Card>

      <Card style={styles.section}>
        <View style={styles.sectionHeading}><Ionicons name="person-outline" size={20} color={colors.textMuted} /><AppText variant="heading">Account</AppText></View>
        <View style={[styles.profileSummary, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={[styles.avatar, { backgroundColor: colors.accent }]}><AppText variant="heading" style={{ color: colors.onAccent }}>{initials}</AppText></View>
          <View style={styles.grow}><AppText variant="heading">{displayName}</AppText><AppText color="muted">{user?.email}</AppText></View>
        </View>
        <View style={[styles.accountActions, { borderTopColor: colors.border }]}>
          <AppText variant="caption" color="muted">ACCOUNT ACTIONS</AppText>
          <SilentPressable
            accessibilityRole="button"
            accessibilityState={{ expanded: changePasswordOpen }}
            onPress={() => {
              if (changePasswordOpen) closePasswordChange();
              else setChangePasswordOpen(true);
            }}
            style={({ pressed }) => [styles.accountOption, { borderColor: colors.border, backgroundColor: colors.background }, pressed && { opacity: 0.72 }]}
          >
            <View style={styles.optionCopy}>
              <Ionicons name="key-outline" size={19} color={colors.textMuted} />
              <View style={styles.grow}>
                <AppText variant="label">Change password</AppText>
                <AppText color="muted">Update the password used to sign in.</AppText>
              </View>
            </View>
            <Ionicons name={changePasswordOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
          </SilentPressable>
          {changePasswordOpen && <View style={styles.passwordForm}>
            <AppInput label="Current password" secureTextEntry autoComplete="current-password" importantForAutofill="yes" value={currentPassword} onChangeText={setCurrentPassword} />
            <AppInput label="New password" secureTextEntry autoComplete="new-password" importantForAutofill="yes" value={newPassword} onChangeText={setNewPassword} />
            <AppInput label="Confirm new password" secureTextEntry autoComplete="new-password" importantForAutofill="yes" value={confirmPassword} onChangeText={setConfirmPassword} />
            {passwordMessage && <AppText color={passwordMessage === 'Password updated.' ? 'success' : 'danger'}>{passwordMessage}</AppText>}
            <AppButton variant="secondary" label="Update password" loading={passwordSaving} onPress={() => void changePassword()} />
          </View>}
          <SilentPressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            style={({ pressed }) => [styles.accountOption, { borderColor: `${colors.danger}40`, backgroundColor: `${colors.danger}0C` }, pressed && { opacity: 0.72 }]}
          >
            <View style={styles.optionCopy}>
              <Ionicons name="log-out-outline" size={19} color={colors.danger} />
              <View style={styles.grow}>
                <AppText variant="label" color="danger">Log out</AppText>
                <AppText color="muted">End your session on this device.</AppText>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.danger} />
          </SilentPressable>
        </View>
      </Card>
      <AppText color="muted" style={styles.version}>Claritard Mobile {appVersion()}</AppText>
    </Screen>
  );
}

function appVersion(): string {
  const version = Constants.expoConfig?.version ?? 'unknown';
  const buildNumber = Constants.expoConfig?.extra?.buildNumber;
  return buildNumber ? `${version}-${buildNumber}` : version;
}

function SettingRow({ label, detail, value, disabled, onChange }: { label: string; detail: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.setting}>
      <View style={styles.grow}>
        <AppText variant="label">{label}</AppText>
        <AppText color="muted">{detail}</AppText>
      </View>
      <AppCheckbox
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 16 }, version: { textAlign: 'center', marginTop: 8 }, sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 }, accents: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  swatchWrap: { alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 16, padding: 8 }, swatch: { width: 34, height: 34, borderRadius: 17 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 14 }, timeField: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 }, accountActions: { gap: 12, borderTopWidth: 1, paddingTop: 16 }, accountOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderWidth: 1, borderRadius: 14, padding: 13 }, optionCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 }, passwordForm: { gap: 12 }, grow: { flex: 1, gap: 3 }, divider: { height: 1 }, popupActions: { flexDirection: 'row', gap: 10 }, popupAction: { flex: 1 },
  profileSummary: { flexDirection: 'row', alignItems: 'center', gap: 13, borderWidth: 1, borderRadius: 16, padding: 14 }, avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
});
