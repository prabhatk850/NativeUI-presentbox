// Values from .env that ship inside the app bundle: the read-only Contentful delivery token, the (public)
// Firebase web config and the API server's URL. Never add CONTENTFUL_MANAGEMENT_TOKEN, it can rewrite the
// whole space. metro.config.js and vite.config.mjs read this same list.
const PUBLIC_ENV = ['CONTENTFUL_DELIVERY_TOKEN', 'FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID', 'API_URL'];

// replaces process.env.NAME with its value at build time (Metro has no env support of its own)
const inlineEnv = ({ types: t }) => ({
  visitor: {
    MemberExpression(path) {
      const name = PUBLIC_ENV.find((n) => path.matchesPattern(`process.env.${n}`));
      if (name) path.replaceWith(t.stringLiteral(process.env[name] ?? ''));
    },
  },
});

module.exports = (api) => {
  // Jest skips .env so tests run on src/mocks; a test that wants Contentful sets process.env itself
  const test = api.env('test');
  if (!test) {
    try {
      process.loadEnvFile();
    } catch {} // no .env: no token, the app runs on src/mocks
  }
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: test ? [] : [inlineEnv],
  };
};
module.exports.PUBLIC_ENV = PUBLIC_ENV;
