// Ergänzt app.json um umgebungsabhängige Teile:
// - Over-the-Air-Updates (EAS Update): Projekt-ID aus app.json (extra.eas.projectId, von „eas init“ gesetzt)
//   oder aus EAS_PROJECT_ID. Ohne ID bleiben Updates aus.
// - Absturzberichte (Sentry): Quelltext-Zuordnungen werden beim Bauen nur hochgeladen, wenn SENTRY_AUTH_TOKEN
//   (+ SENTRY_ORG, SENTRY_PROJECT) gesetzt ist; sonst baut alles wie bisher. Der DSN kommt über EXPO_PUBLIC_SENTRY_DSN.
module.exports = ({ config }) => {
  const sentry = [
    '@sentry/react-native/expo',
    {
      organization: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      url: process.env.SENTRY_URL || 'https://de.sentry.io/',
      disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN,
    },
  ];
  // Mitteilungen auf Android: Pfad zur Firebase-Datei, beim Store-Build als Datei-Variable bei EAS (docs/freunde.md).
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  const android = googleServicesFile ? { ...config.android, googleServicesFile } : config.android;
  const base = { ...config, android, plugins: [...(config.plugins ?? []), sentry] };
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  if (!projectId) {
    return { ...base, updates: { enabled: false } };
  }
  return {
    ...base,
    runtimeVersion: { policy: 'appVersion' },
    updates: {
      enabled: true,
      url: `https://u.expo.dev/${projectId}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 4000,
      requestHeaders: { 'expo-channel-name': 'production' },
    },
    extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
  };
};
