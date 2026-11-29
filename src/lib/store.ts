import { create } from 'zustand';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface AppStoreState {
  darkMode: boolean;
  toggleDarkMode: () => void;
  toasts: ToastNotice[];
  pushToast: (tone: ToastNotice['tone'], message: string) => void;
  dismissToast: (id: string) => void;

  // Rate limit timestamps in memory
  bidTimestamps: number[];
  messageTimestamps: number[];
  jobTimestamps: number[];
  recordActionTimestamp: (bucket: 'bid' | 'message' | 'job', next: number[]) => void;
}

function getInitialDarkMode(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem('vibeworking_theme') === 'dark';
  } catch {
    return false;
  }
}

const initialDark = getInitialDarkMode();

if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('dark', initialDark);
}

export const useAppStore = create<AppStoreState>((set) => ({
  darkMode: initialDark,
  toggleDarkMode: () =>
    set((state) => {
      const next = !state.darkMode;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
      }
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('vibeworking_theme', next ? 'dark' : 'light');
        }
      } catch {
        // Ignore storage restrictions
      }
      return { darkMode: next };
    }),

  toasts: [],
  pushToast: (tone, message) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-1), { id, tone, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  bidTimestamps: [],
  messageTimestamps: [],
  jobTimestamps: [],
  recordActionTimestamp: (bucket, next) =>
    set(() => {
      if (bucket === 'bid') return { bidTimestamps: next };
      if (bucket === 'message') return { messageTimestamps: next };
      return { jobTimestamps: next };
    }),
}));
