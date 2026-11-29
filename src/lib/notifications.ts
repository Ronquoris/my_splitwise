/**
 * Push + local notifications.
 *
 * - Remote push uses Expo's push service. On Android a standalone build also needs
 *   FCM credentials uploaded to EAS once (see README "Push notifications").
 *   Until then token registration fails quietly and only local notifications work.
 * - Everything is a no-op on web.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';

type NotificationsModule = typeof import('expo-notifications');
let mod: NotificationsModule | null = null;
let handlerSet = false;

function load(): NotificationsModule | null {
  if (Platform.OS === 'web') return null;
  if (!mod) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      mod = require('expo-notifications') as NotificationsModule;
    } catch {
      mod = null;
    }
  }
  if (mod && !handlerSet) {
    handlerSet = true;
    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  }
  return mod;
}

async function ensurePermission(N: NotificationsModule): Promise<boolean> {
  if (Platform.OS === 'android') {
    await N.setNotificationChannelAsync('default', {
      name: 'Expense updates',
      importance: N.AndroidImportance.DEFAULT,
    });
  }
  const current = await N.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await N.requestPermissionsAsync();
  return asked.granted;
}

/** Returns an Expo push token, or null when push isn't available (web, emulator setup, no FCM creds, denied). */
export async function registerForPush(): Promise<string | null> {
  const N = load();
  if (!N) return null;
  try {
    if (!(await ensurePermission(N))) return null;
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ||
      (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    const token = await N.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return token.data || null;
  } catch (err: any) {
    console.log('[push] not available:', err?.message || err);
    return null;
  }
}

/** Local notification shown immediately (used while push is not configured). */
export async function notifyLocally(title: string, body: string): Promise<void> {
  const N = load();
  if (!N) return;
  try {
    if (!(await N.getPermissionsAsync()).granted) return;
    await N.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {}
}

/** Sends a push to Expo push tokens (max 100 per request). Failures are logged, never thrown. */
export async function sendPush(tokens: string[], title: string, body: string, data?: Record<string, string>) {
  const unique = Array.from(new Set(tokens.filter((t) => typeof t === 'string' && t.startsWith('ExponentPushToken'))));
  if (!unique.length || Platform.OS === 'web') return;
  for (let i = 0; i < unique.length; i += 100) {
    try {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(unique.slice(i, i + 100).map((to) => ({ to, title, body, data, sound: 'default' }))),
      });
    } catch (err: any) {
      console.log('[push] send failed:', err?.message || err);
    }
  }
}
