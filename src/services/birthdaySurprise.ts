export const BIRTHDAY_STORAGE_KEY = 'robobuddy_max_birthday_surprise_v1';
export const MAX_BIRTHDAY_ENTRIES = 25;
export const MAX_FRIEND_NAME_LENGTH = 50;

export interface BirthdayEntry {
  id: string;
  friendName: string;
  birthdayDate: string; // YYYY-MM-DD
  createdAt: number;
  updatedAt: number;
}

export interface BirthdayCountdownInfo {
  isToday: boolean;
  daysUntil: number;
  label: string;
  formattedDate: string;
}

export interface BirthdayWishContent {
  title: string;
  text: string;
  speechText: string;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizeFriendName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FRIEND_NAME_LENGTH);
}

export function isValidBirthdayDate(dateStr: string): boolean {
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isBirthdayToday(birthdayDate: string, now: Date = new Date()): boolean {
  if (!isValidBirthdayDate(birthdayDate)) return false;
  const [, monthStr, dayStr] = birthdayDate.split('-');
  const bMonth = Number(monthStr);
  const bDay = Number(dayStr);

  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1;
  const curDay = now.getDate();

  if (bMonth === curMonth && bDay === curDay) {
    return true;
  }
  // Celebrate Feb 29 birthdays on Feb 28 in non-leap years
  if (bMonth === 2 && bDay === 29 && !isLeapYear(curYear) && curMonth === 2 && curDay === 28) {
    return true;
  }
  return false;
}

export function getBirthdayCountdown(
  birthdayDate: string,
  now: Date = new Date(),
): BirthdayCountdownInfo {
  if (!isValidBirthdayDate(birthdayDate)) {
    return {
      isToday: false,
      daysUntil: 0,
      label: 'Invalid date',
      formattedDate: birthdayDate,
    };
  }
  const [, monthStr, dayStr] = birthdayDate.split('-');
  const bMonth = Number(monthStr);
  const bDay = Number(dayStr);

  const formattedDate = (() => {
    try {
      const displayDate = new Date(Date.UTC(Number(birthdayDate.slice(0, 4)), bMonth - 1, bDay));
      return displayDate.toLocaleDateString(undefined, {
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      });
    } catch {
      return `${monthStr}/${dayStr}`;
    }
  })();

  if (isBirthdayToday(birthdayDate, now)) {
    return {
      isToday: true,
      daysUntil: 0,
      label: 'Today!',
      formattedDate,
    };
  }

  const curYear = now.getFullYear();
  const todayUtc = Date.UTC(curYear, now.getMonth(), now.getDate());

  const makeTargetUtc = (year: number) => {
    const targetDay = bMonth === 2 && bDay === 29 && !isLeapYear(year) ? 28 : bDay;
    return Date.UTC(year, bMonth - 1, targetDay);
  };

  let targetUtc = makeTargetUtc(curYear);
  if (targetUtc < todayUtc) {
    targetUtc = makeTargetUtc(curYear + 1);
  }
  const daysUntil = Math.round((targetUtc - todayUtc) / 86_400_000);

  return {
    isToday: false,
    daysUntil,
    label: daysUntil === 1 ? 'Tomorrow!' : `In ${daysUntil} days`,
    formattedDate,
  };
}

export function buildBirthdayWish(friendName: string): BirthdayWishContent {
  const safeName = normalizeFriendName(friendName) || 'my friend';
  const displayMessage = `Hey ${safeName}! 🤖 I've got a special surprise just for you! Happy Birthday! 🎂 You're such an amazing person, and I hope this year brings you lots of happiness, success, and unforgettable memories. Keep smiling and shining! Have the best birthday ever! With love and best wishes, your AI buddy MAX!`;
  const speechMessage = `Hey ${safeName}! I've got a special surprise just for you! Happy Birthday! You're such an amazing person, and I hope this year brings you lots of happiness, success, and unforgettable memories. Keep smiling and shining! Have the best birthday ever! With love and best wishes, your AI buddy MAX!`;
  return {
    title: `Happy Birthday, ${safeName}!`,
    text: displayMessage,
    speechText: speechMessage,
  };
}

export function getTodaysBirthdays(
  entries: BirthdayEntry[],
  now: Date = new Date(),
): BirthdayEntry[] {
  return entries.filter((entry) => isBirthdayToday(entry.birthdayDate, now));
}

export function loadBirthdaysFromStorage(): BirthdayEntry[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(BIRTHDAY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(
        (item): item is BirthdayEntry =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as BirthdayEntry).id === 'string' &&
          typeof (item as BirthdayEntry).friendName === 'string' &&
          typeof (item as BirthdayEntry).birthdayDate === 'string' &&
          normalizeFriendName((item as BirthdayEntry).friendName).length > 0 &&
          isValidBirthdayDate((item as BirthdayEntry).birthdayDate),
      )
      .slice(0, MAX_BIRTHDAY_ENTRIES)
      .map((item) => ({
        id: item.id,
        friendName: normalizeFriendName(item.friendName),
        birthdayDate: item.birthdayDate.trim(),
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

export function saveBirthdaysToStorage(entries: BirthdayEntry[]): {
  ok: boolean;
  errorMessage?: string;
} {
  const storage = getSafeStorage();
  if (!storage) {
    return {
      ok: false,
      errorMessage: 'Browser local storage is unavailable; birthday could not be saved permanently.',
    };
  }
  try {
    storage.setItem(
      BIRTHDAY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_BIRTHDAY_ENTRIES)),
    );
    return { ok: true };
  } catch {
    return {
      ok: false,
      errorMessage: 'Could not save birthday details (storage quota or permissions blocked).',
    };
  }
}

export function createBirthdayEntry(
  friendName: string,
  birthdayDate: string,
  existing: BirthdayEntry[] = [],
): { entry?: BirthdayEntry; error?: string } {
  const cleanName = normalizeFriendName(friendName);
  const cleanDate = birthdayDate.trim();
  if (cleanName.length < 1) {
    return { error: "Please enter your friend's name." };
  }
  if (!isValidBirthdayDate(cleanDate)) {
    return { error: 'Please select a valid birthday date.' };
  }
  if (existing.length >= MAX_BIRTHDAY_ENTRIES) {
    return { error: `You can save up to ${MAX_BIRTHDAY_ENTRIES} birthdays.` };
  }
  const dup = existing.some(
    (e) =>
      e.friendName.toLowerCase() === cleanName.toLowerCase() &&
      e.birthdayDate.slice(5) === cleanDate.slice(5),
  );
  if (dup) {
    return { error: `${cleanName}'s birthday is already saved.` };
  }

  const now = Date.now();
  return {
    entry: {
      id: `bday-${now}-${Math.random().toString(36).slice(2, 6)}`,
      friendName: cleanName,
      birthdayDate: cleanDate,
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function updateBirthdayEntry(
  id: string,
  friendName: string,
  birthdayDate: string,
  existing: BirthdayEntry[],
): { entries?: BirthdayEntry[]; updated?: BirthdayEntry; error?: string } {
  const cleanName = normalizeFriendName(friendName);
  const cleanDate = birthdayDate.trim();
  if (cleanName.length < 1) {
    return { error: "Please enter your friend's name." };
  }
  if (!isValidBirthdayDate(cleanDate)) {
    return { error: 'Please select a valid birthday date.' };
  }
  const target = existing.find((e) => e.id === id);
  if (!target) {
    return { error: 'Birthday entry not found.' };
  }
  const dup = existing.some(
    (e) =>
      e.id !== id &&
      e.friendName.toLowerCase() === cleanName.toLowerCase() &&
      e.birthdayDate.slice(5) === cleanDate.slice(5),
  );
  if (dup) {
    return { error: `${cleanName}'s birthday is already saved.` };
  }

  const updated: BirthdayEntry = {
    ...target,
    friendName: cleanName,
    birthdayDate: cleanDate,
    updatedAt: Date.now(),
  };
  return {
    updated,
    entries: existing.map((e) => (e.id === id ? updated : e)),
  };
}
