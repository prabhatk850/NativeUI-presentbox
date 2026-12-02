import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';

// Stories run on the in-memory account API (src/mocks/api.ts) instead of the real server: every import of
// src/api ("../api", "../../api", …) resolves to it, and stories seed it like the app would (addAddress, …).
const fakeApi = fileURLToPath(new URL('../src/mocks/api.ts', import.meta.url));

/** @type { import('@storybook/react-native-web-vite').StorybookConfig } */
export default {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  framework: { name: '@storybook/react-native-web-vite', options: {} },
  viteFinal: (config) => mergeConfig(config, { resolve: { alias: [{ find: /^(\.\.\/)+api$/, replacement: fakeApi }] } }),
};
