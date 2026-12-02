const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { PUBLIC_ENV } = require('./babel.config');

try {
  process.loadEnvFile();
} catch {}

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  // babel.config.js inlines these .env values; changing one must rebuild, not reuse cached files
  cacheVersion: PUBLIC_ENV.map((name) => process.env[name] ?? '').join('|'),
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
