// Metro-Konfiguration: ML-Dateien (ONNX-Modell, WASM-Laufzeit) als Assets bündeln.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('onnx', 'wasm');

module.exports = config;
