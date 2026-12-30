/**
 * Meal reminder notifications (local ones, raised by this phone).
 *
 * A daily reminder fires at each cutoff in MEAL_CUTOFFS. It is a fixed message:
 * the phone cannot ask the server while the app is closed. When the app is
 * opened or brought back, checkUnloggedMealsForNow() names the residents whose
 * meals are still unrecorded, once per meal.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getUnloggedMeals } from './api';
import { MEAL_CUTOFFS, sendUnloggedAlerts } from './mealReminders';

// How to handle notifications when the app is in the foreground.
// Wrapped in try/catch and skipped on web — in Expo Go on newer SDKs the
// notifications native module can be unavailable and throw at registration,
// which otherwise cascades into an RCTEventEmitter bridge error.
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // notifications not available in this runtime — reminders simply won't fire
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    // Android 13+ shows the permission prompt only once a channel exists.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Meal reminders',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export async function scheduleMealReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    for (const { mealType, hour, minute } of MEAL_CUTOFFS) {
      const id = `meal-reminder-${mealType}`;
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
      const label = mealType.charAt(0).toUpperCase() + mealType.slice(1);
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
          title: `${label} meal check`,
          body: `Time to check if all ${mealType} trays have been logged.`,
          data: { mealType },
        },
        trigger: {
          // DAILY works on both platforms; CALENDAR is iOS only.
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
        },
      });
    }
  } catch {
    // notifications unavailable in this runtime
  }
}

export async function checkUnloggedMealsForNow(): Promise<void> {
  if (Platform.OS === 'web') return;
  await sendUnloggedAlerts(new Date(), {
    store: AsyncStorage,
    getUnlogged: (mealType) => getUnloggedMeals(mealType),
    notify: (content) => Notifications.scheduleNotificationAsync({ content, trigger: null }),
  });
}
