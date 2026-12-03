import { Alert, AlertButton } from 'react-native';

// Promise-less alert helper matching the nipange app's showAlert signature:
// showAlert(title, message, buttons?) — last-resort UX for chat actions.
export function showAlert(
  title: string,
  message = '',
  buttons?: AlertButton[],
): void {
  Alert.alert(title, message || undefined, buttons);
}
