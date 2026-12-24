// Metro for the app: Expo's defaults, plus one cut of the bundle (B49, 05 §16). Zod exports the error messages of
// some 60 languages and Metro keeps every one; no member sees a zod message (visible text is i18n keys), so only
// English, zod's own default, is bundled (zod-locales.js). `z.locales` other than `en` is therefore not there.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    moduleName === '../locales/index.js' &&
    /node_modules[\\/]zod[\\/]/.test(context.originModulePath)
  ) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'zod-locales.js') };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
