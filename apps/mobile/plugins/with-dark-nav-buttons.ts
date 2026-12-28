// The app is light in every theme, and draws under Android's three navigation buttons. React Native picks their
// colour by the phone's theme while the bar's contrast is enforced, so with the phone in dark mode they came out
// white on our white pages (Android 11 run 52243240956). With enforcement off it leaves the theme's choice alone:
// dark buttons.
import { AndroidConfig, type ConfigPlugin, withAndroidStyles } from 'expo/config-plugins';

type Styles = AndroidConfig.Resources.ResourceXML;

const ITEMS = [
  { name: 'android:windowLightNavigationBar', value: 'true', targetApi: '27' },
  { name: 'android:enforceNavigationBarContrast', value: 'false', targetApi: '29' },
];

export const darkNavButtons = (styles: Styles): Styles =>
  ITEMS.reduce(
    (xml, item) =>
      AndroidConfig.Styles.assignStylesValue(xml, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        ...item,
      }),
    styles,
  );

const withDarkNavButtons: ConfigPlugin = (config) =>
  withAndroidStyles(config, (cfg) => {
    cfg.modResults = darkNavButtons(cfg.modResults);
    return cfg;
  });

export default withDarkNavButtons;
