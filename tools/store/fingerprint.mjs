// Fingerabdruck der nativen Teile (Module, app.json, Icon) je Plattform. Bleibt er gleich, reicht ein stilles Update;
// ändert er sich, braucht es eine neue Store-Fassung (Workflow „Store: neue Fassung bei Bedarf“).
// Aufruf: node tools/store/fingerprint.mjs android|ios
import { createRequire } from 'node:module';

const { createFingerprintAsync, SourceSkips } = createRequire(import.meta.url)('@expo/fingerprint');
const platform = process.argv[2];
if (platform !== 'android' && platform !== 'ios') throw new Error('Plattform fehlt: android oder ios');

// app.config.js liest diese Werte; fest, damit der Abdruck nicht von der Umgebung abhängt.
Object.assign(process.env, { SENTRY_ORG: 'x', SENTRY_PROJECT: 'x', SENTRY_URL: 'https://de.sentry.io/', SENTRY_AUTH_TOKEN: '', EAS_PROJECT_ID: '' });

const { hash } = await createFingerprintAsync(process.cwd(), {
  platforms: [platform],
  // Einreich-Einstellungen und Skripte ändern die App nicht.
  ignorePaths: ['eas.json', '.gitignore'],
  sourceSkips: SourceSkips.PackageJsonScriptsAll | SourceSkips.ExpoConfigExtraSection,
});
process.stdout.write(`${hash}\n`);
