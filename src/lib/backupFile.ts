import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { BackupStore } from '@/data/service/autoBackup';

/** Writes the backup to a temporary file and opens the phone's share menu (Drive, e-posta…). */
export async function shareBackupFile(
  name: string,
  text: string,
  { mimeType = 'application/json', title = 'Yedeği kaydet veya gönder', uti = 'public.json' } = {},
): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Paylaşım bu cihazda kullanılamıyor.');
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: title,
    UTI: uti,
  });
}

/** Lets the person pick a backup file; null when cancelled. */
export async function pickBackupFile(): Promise<{ name: string; text: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return { name: asset.name, text: await new File(asset.uri).text() };
}

/** Lets the person pick a spreadsheet to import; null when cancelled. */
export async function pickImportFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const result = await DocumentPicker.getDocumentAsync({
    // Android names CSV files several ways; what the file is, is checked when it is read.
    type: '*/*',
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return { name: asset.name, bytes: await new File(asset.uri).bytes() };
}

/** The app's own backup folder (files/yedek/): the only thing Android's backup to Google carries. */
function backupDir(): Directory {
  const dir = new Directory(Paths.document, 'yedek');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** The backup folder as a store for the automatic backups. */
export const phoneBackupStore: BackupStore = {
  list: async () =>
    backupDir()
      .list()
      .flatMap((f) => (f instanceof File ? [f.name] : [])),
  read: (name) => new File(backupDir(), name).text(),
  write: async (name, text) => {
    const file = new File(backupDir(), name);
    if (file.exists) file.delete();
    file.create();
    await file.write(text);
  },
  remove: async (name) => {
    const file = new File(backupDir(), name);
    if (file.exists) file.delete();
  },
};
