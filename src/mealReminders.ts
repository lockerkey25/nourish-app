/**
 * Decides which "meal not recorded" alerts to send.
 *
 * Kept free of Expo imports so it can be tested with plain Node.
 */
export type MealType = 'breakfast' | 'lunch' | 'dinner';

export const MEAL_CUTOFFS: { mealType: MealType; hour: number; minute: number }[] = [
  { mealType: 'breakfast', hour: 10, minute: 0 },
  { mealType: 'lunch', hour: 14, minute: 0 },
  { mealType: 'dinner', hour: 20, minute: 0 },
];

type Unlogged = {
  resident_id: number;
  name: string;
  meal_id: number;
  meal_type: MealType;
  meal_date: string;
};

export type Alert = {
  title: string;
  body: string;
  data: { residentId: number; mealId: number };
};

export type AlertDeps = {
  store: {
    getItem: (key: string) => Promise<string | null>;
    setItem: (key: string, value: string) => Promise<void>;
  };
  getUnlogged: (mealType: MealType) => Promise<Unlogged[]>;
  notify: (alert: Alert) => Promise<unknown>;
};

let running: Promise<void> | null = null;

/** Safe to call often: a check already in progress is shared, not repeated. */
export function sendUnloggedAlerts(now: Date, deps: AlertDeps): Promise<void> {
  running ??= check(now, deps).finally(() => {
    running = null;
  });
  return running;
}

async function check(now: Date, { store, getUnlogged, notify }: AlertDeps) {
  for (const { mealType, hour, minute } of MEAL_CUTOFFS) {
    const cutoff = new Date(now);
    cutoff.setHours(hour, minute, 0, 0);
    if (now < cutoff) continue;

    try {
      for (const meal of await getUnlogged(mealType)) {
        const key = `notif-sent-${meal.meal_id}-${meal.meal_date}`;
        if (await store.getItem(key)) continue;

        await notify({
          title: 'Meal not recorded',
          body: `No ${mealType} record for ${meal.name} on ${meal.meal_date}. Please check the tray and log it.`,
          data: { residentId: meal.resident_id, mealId: meal.meal_id },
        });
        // Saved only after the alert is shown, so a failure is retried next time.
        await store.setItem(key, '1');
      }
    } catch {
      // Server or notifications unavailable: the next check tries again.
    }
  }
}
