// Metro-Konfiguration: ML-Dateien (ONNX-Modell, WASM-Laufzeit) als Assets bündeln.
// Über Sentry, damit jedes Bündel eine Debug-ID trägt (Absturzberichte zeigen dann echte Quelltextzeilen).
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);
config.resolver.assetExts.push('onnx', 'wasm');

module.exports = config;
