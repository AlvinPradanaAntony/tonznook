export const PRAYER_KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export const DEMO_PRAYER_TIME_ZONE = "Asia/Jakarta";

// The Bandung fixture repeats the same WIB schedule each day.
const WIB_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

export function getDemoPrayerDay(now: number, offset = 0) {
  const midnight = Math.floor((now + WIB_OFFSET) / DAY) * DAY - WIB_OFFSET;
  const start = midnight + offset * DAY;
  const at = (hour: number, minute: number) => start + (hour * 60 + minute) * 60_000;

  return {
    imsak: at(4, 0),
    fajr: at(4, 10),
    sunrise: at(5, 25),
    // The demo sky enters late morning daylight before the Dhuhr prayer.
    daylightStart: at(10, 0),
    dhuhr: at(11, 40),
    asr: at(15, 0),
    maghrib: at(17, 50),
    isha: at(19, 0),
  };
}

export function getDemoPrayerSchedule(now: number) {
  const today = getDemoPrayerDay(now);
  const tomorrow = now >= today.isha;
  const day = tomorrow ? getDemoPrayerDay(now, 1) : today;
  const next = PRAYER_KEYS.find((key) => day[key] > now) ?? "fajr";
  return { day, tomorrow, next };
}

export function getDemoPrayerSkyPhase(now: number, today = getDemoPrayerDay(now)) {
  if (now < today.fajr || now >= today.isha) return "night";
  if (now < today.sunrise) return "dawn";
  if (now < today.daylightStart) return "morning";
  if (now < today.asr) return "day";
  return "dusk";
}
