/** How the database was opened this time (secureOpen.ts; shown in Ayarlar › Veri). */
export type OpenReport =
  | { state: 'encrypted' }
  | { state: 'new' }
  | { state: 'migrated'; tables: number }
  /** Encrypting an older database failed; it stays plain and is tried again next time. */
  | { state: 'plain'; reason: string }
  /** Its key was gone: the file was kept under another name and an empty one started. */
  | { state: 'unreadable'; keptAs: string };

let report: OpenReport | null = null;

/** null in the web preview (no encryption there) and before the database is opened. */
export const lastOpenReport = (): OpenReport | null => report;
export const setOpenReport = (r: OpenReport) => {
  report = r;
};
