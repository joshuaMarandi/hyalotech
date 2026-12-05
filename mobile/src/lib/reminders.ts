import * as Notifications from "expo-notifications";
import { translate, storedLocale } from "../i18n";
import { getMeta, setMeta } from "./db";
import { upcomingTasks } from "./repo-soil";

const CHANNEL = "plan-reminders";
/** Android keeps a limited number of alarms per app; the nearest tasks win. */
const MAX_REMINDERS = 40;
const REMIND_HOUR = 7;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/** Asks once for permission to show reminders. Returns whether they are allowed. */
export async function enableReminders(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (getMeta("reminders_asked") === "1" && !current.canAskAgain) return false;
  setMeta("reminders_asked", "1");
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/**
 * Replaces all scheduled reminders with one at 07:00 on the due day of each
 * open calendar task. Runs after every sync and after a task is ticked.
 */
export async function rescheduleReminders(): Promise<void> {
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;
  const locale = storedLocale();
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: translate(locale, "plans.reminderChannel"),
    importance: Notifications.AndroidImportance.DEFAULT,
  });
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  const tasks = upcomingTasks()
    .map((t) => {
      const [y, m, d] = t.entry.due_on.split("-").map(Number);
      return { ...t, at: new Date(y, m - 1, d, REMIND_HOUR, 0, 0) };
    })
    .filter((t) => t.at.getTime() > now)
    .slice(0, MAX_REMINDERS);
  for (const t of tasks) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: translate(locale, "plans.reminderTitle", { code: t.plan.rec_code }),
        body: t.entry.activity,
        data: { planId: t.plan.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: t.at, channelId: CHANNEL },
    });
  }
}
