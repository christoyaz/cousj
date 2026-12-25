// Metro's Babel: Expo's preset. In a release build Paper's own plugin imports each component the app uses from its
// file, so the rest of the library is not bundled (B49, 05 §16).
const path = require('node:path');

module.exports = (api) => {
  api.cache.using(() => process.env.NODE_ENV);
  return {
    presets: ['babel-preset-expo'],
    env: {
      production: {
        plugins: [
          ['react-native-paper/babel', { mappings: path.join(__dirname, 'paper-mappings.js') }],
        ],
      },
    },
  };
};
