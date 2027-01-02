import { describe, expect, it, jest } from '@jest/globals';

import { settingsForBackup, useSettings } from '../settings';

jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: { getItemSync: () => null, setItemSync: () => {}, removeItemSync: () => {} },
}));

/** Tied to this phone: the lock and screen protection, and notes about this phone's own files. */
const STAYS_ON_THE_PHONE = [
  'lockEnabled',
  'lockAfter',
  'startHidden',
  'secureScreen',
  'onboarded',
  'autoBackupAt',
  'externalBackupAt',
  'backupRemindAfter',
];

describe('the settings in a backup', () => {
  it('are all the saved ones, so a new install looks as the old one did', () => {
    const saved = useSettings.persist.getOptions().partialize!(useSettings.getState()) as object;
    const expected = Object.keys(saved).filter((k) => !STAYS_ON_THE_PHONE.includes(k));
    expect(Object.keys(settingsForBackup()).sort()).toEqual(expected.sort());
  });
});
