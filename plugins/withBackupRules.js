/**
 * Android Auto Backup (docs/03-TEKNIK-MIMARI.md §9.1): Google's backup of the phone carries
 * only the app's backup files (files/yedek/), never the database or the settings.
 *
 * - The database is encrypted with a key kept in the Android Keystore, which never leaves the
 *   phone: a restored copy could not be opened on another phone.
 * - The backup files are plain JSON in the app's own storage; Google's backup is encrypted
 *   with the phone's screen lock.
 * - On a new phone the files come back with the app, and the welcome screen offers them.
 */
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const RULES = 'yt_backup_rules';
const EXTRACTION = 'yt_data_extraction_rules';
const INCLUDE = '<include domain="file" path="yedek/" />';

const FILES = {
  [`${RULES}.xml`]: `<?xml version="1.0" encoding="utf-8"?>
<!-- Android 11 and older: only the app's backup files. -->
<full-backup-content>
    ${INCLUDE}
</full-backup-content>
`,
  [`${EXTRACTION}.xml`]: `<?xml version="1.0" encoding="utf-8"?>
<!-- Android 12 and newer: only the app's backup files, to the cloud and phone to phone. -->
<data-extraction-rules>
    <cloud-backup>
        ${INCLUDE}
    </cloud-backup>
    <device-transfer>
        ${INCLUDE}
    </device-transfer>
</data-extraction-rules>
`,
};

const withBackupRules = (config) => {
  config = withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.$['android:allowBackup'] = 'true';
    app.$['android:fullBackupContent'] = `@xml/${RULES}`;
    app.$['android:dataExtractionRules'] = `@xml/${EXTRACTION}`;
    return c;
  });
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(dir, { recursive: true });
      for (const [name, text] of Object.entries(FILES)) {
        fs.writeFileSync(path.join(dir, name), text);
      }
      return c;
    },
  ]);
};

module.exports = withBackupRules;
