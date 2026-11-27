// Ergänzt app.json um die Konfiguration für Over-the-Air-Updates (EAS Update).
// Die Projekt-ID kommt aus app.json (extra.eas.projectId, von „eas init“ gesetzt)
// oder aus der Umgebungsvariable EAS_PROJECT_ID. Ohne ID bleiben Updates aus.
module.exports = ({ config }) => {
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  if (!projectId) {
    return { ...config, updates: { enabled: false } };
  }
  return {
    ...config,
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
