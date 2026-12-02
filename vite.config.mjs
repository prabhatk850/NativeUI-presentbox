import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import reactNativeWeb from 'vite-plugin-react-native-web';
import babelConfig from './babel.config.js';

// the .env values allowed into the bundle, the same list Metro inlines
const { PUBLIC_ENV } = babelConfig;

// Web build of the same app: react-native is aliased to react-native-web by the plugin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), PUBLIC_ENV);
  return {
    plugins: [react(), reactNativeWeb()],
    resolve: {
      // react-native-svg imports the native asset registry; react-native-web ships the same API
      alias: { '@react-native/assets-registry/registry': 'react-native-web/dist/modules/AssetRegistry' },
    },
    define: Object.fromEntries(PUBLIC_ENV.map((name) => [`process.env.${name}`, JSON.stringify(env[name] ?? '')])),
    build: { outDir: 'dist-web' },
  };
});
