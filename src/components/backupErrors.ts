import type { BackupError } from '@/data/service/backup';

/** Why a chosen backup file cannot be used. */
export const BACKUP_ERRORS: Record<BackupError, string> = {
  NOT_JSON: 'Bu dosya bir yedek dosyası değil (okunamadı).',
  NOT_A_BACKUP: 'Bu dosya Yatırım Takip yedeği değil.',
  NEWER_VERSION: 'Yedek, uygulamanın daha yeni bir sürümüyle alınmış. Önce uygulamayı güncelle.',
  MALFORMED: 'Yedek dosyası bozuk görünüyor; hiçbir şey değiştirilmedi.',
  INVALID_RECORDS: 'Yedekte geçersiz bir kayıt var; hiçbir şey değiştirilmedi.',
  INCONSISTENT:
    'Yedekteki kayıtlar tutarsız (eldekinden fazla satış gibi); hiçbir şey değiştirilmedi.',
};
