// How a token weight is drawn on Android (issue 1418, system-1), written out so a test does not lean on the
// code it checks: 500 is the medium family at weight 'normal', every other weight stays a weight.
import type { TextStyle } from 'react-native';

export const androidFace = (
  fontWeight: TextStyle['fontWeight'],
  os: 'ios' | 'android' = 'android',
) =>
  os === 'android' && fontWeight === '500'
    ? ({ fontFamily: 'sans-serif-medium', fontWeight: 'normal' } as const)
    : { fontWeight };
