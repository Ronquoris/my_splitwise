/**
 * Drop-in replacement for React Native's Alert.
 * React Native Web implements Alert.alert as a no-op, so on the web build
 * confirmations ("Delete expense?") and error messages silently did nothing.
 * On web this uses window.confirm / window.alert; on iOS/Android it is the native Alert.
 */
import { Alert as RNAlert, AlertButton, Platform } from 'react-native';

function webAlert(title: string, message?: string, buttons?: AlertButton[]) {
  const text = message ? `${title}\n\n${message}` : title;
  const list = buttons || [];
  const actionable = list.filter((b) => b.style !== 'cancel');
  const cancel = list.find((b) => b.style === 'cancel');

  if (list.length <= 1 || actionable.length === 0) {
    window.alert(text);
    (list[0] || cancel)?.onPress?.();
    return;
  }
  // Confirm dialogs: OK runs the (last) non-cancel action, Cancel runs the cancel action.
  if (window.confirm(text)) actionable[actionable.length - 1].onPress?.();
  else cancel?.onPress?.();
}

export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (Platform.OS === 'web') webAlert(title, message, buttons);
    else RNAlert.alert(title, message, buttons);
  },
};

/** Promise-based confirm, e.g. `if (await confirmAsync('Delete?', '...', 'Delete')) ...` */
export function confirmAsync(title: string, message: string, confirmText = 'OK', destructive = false): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}
