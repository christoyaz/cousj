// Paper's own list of where each export lives, for react-native-paper/babel (B49, 05 §16), plus the one export the
// app uses that the list misses: without it theme.ts imports Paper's index, and every component is bundled.
const paper = require('react-native-paper/lib/mappings.json');

module.exports = {
  ...paper,
  mappings: {
    ...paper.mappings,
    MD3LightTheme: { path: 'lib/module/styles/themes', name: 'MD3LightTheme' },
  },
};
