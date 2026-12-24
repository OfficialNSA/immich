import type { ShortcutOptions } from '@immich/ui';

export const toPressShortcut = (key: string, action: () => void): ShortcutOptions => ({
  shortcut: { key },
  onShortcut: ({ repeat }) => {
    if (!repeat) {
      action();
    }
  },
});
