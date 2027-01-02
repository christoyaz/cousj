// Avatar (07 §5.13, 05 §4.6): Paper's Avatar.Text, the initials of a member's full name in the navy ink on
// the navy tint (primaryContainer / onPrimaryContainer), 32, 40, 64 or 80 dp (M15's header). It always sits beside the name,
// so the screen reader skips it. A photo (X1, `uri`: a link of get-media-url) takes the same circle, with the
// initials as its fallback when it cannot be read.
// The circle keeps its size at every text size and the full name beside it grows, so the initials keep
// their 100 % size (a cap of 1) on the circle's own line height: at Android 200 % Paper's label grew to the
// circle's width and was cut to "K…" (B05b large text). A cap of 1 is below 05 §14's ≥ 2, so it was the
// student's to decide: kept on Wed 9 Dec 2026, and 07 §3.3 and 05 §14 now list it (decisions log Tue 1 Dec
// 2026).
import { tokens } from '@cousj/design-tokens';
import { createContext, useContext, useState } from 'react';
import { Platform } from 'react-native';
import { Avatar as PaperAvatar } from 'react-native-paper';
import { platformFace } from '../theme/android-medium';
import { useAppTheme } from '../theme/theme';
import { hiddenFromAccessibility } from './state';

/** Whose photo an avatar shows: a member's, or, on a search row, the driver of a trip. */
export type AvatarPhoto =
  { memberId: string; tripId?: string } | { memberId?: never; tripId: string };

const noLink: (owner: AvatarPhoto | null) => string | null = () => null;

/** The hook that reads a photo's link; the app gives it (features/photo's PhotoProvider). It never changes. */
export const AvatarPhotoContext = createContext(noLink);

/** The photo of a person a read names, only when it says they have one. */
export const photoOf = (
  person: { id: string; hasPhoto?: boolean } | null | undefined,
): AvatarPhoto | null => (person?.hasPhoto === true ? { memberId: person.id } : null);

const SIZE = {
  sm: 'avatarSm',
  md: 'avatarMd',
  row: 'avatarMd',
  lg: 'avatarLg',
  xl: 'avatarXl',
} as const;
/** The initials by circle, as the boards draw them (issue 1418, system-5). */
const INITIALS = {
  sm: 'caption',
  md: 'secondary',
  row: 'body',
  lg: 'screenTitle',
  xl: 'screenTitle',
} as const;

/** The initials do not grow with the OS text size: the name beside them does (kept, see above). */
const INITIALS_CAP = 1;

/** The first letter of the first and of the last word of a name, upper case ("Léa Azar" → "LA"). */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((word) => word !== '');
  const first = words[0];
  if (first === undefined) return '';
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  // Array.from takes a letter by its code point, so an accented capital stays whole.
  const letter = (word: string | undefined) => (word === undefined ? '' : Array.from(word)[0]);
  return `${letter(first) ?? ''}${letter(last) ?? ''}`.toLocaleUpperCase();
}

export interface AvatarProps {
  /** The member's full name, shown beside the avatar. */
  name: string;
  size?: keyof typeof SIZE;
  /** Grey, for a row that can only be read (M14's Past). */
  muted?: boolean;
  /** The photo's link; none, or one that fails, shows the initials. */
  uri?: string | null;
  /** Another member's photo, read by the app (ride contexts only). */
  photo?: AvatarPhoto | null;
  testID?: string;
}

export function Avatar({
  name,
  size = 'md',
  muted = false,
  uri = null,
  photo = null,
  testID = 'avatar',
}: AvatarProps) {
  const theme = useAppTheme();
  const usePhoto = useContext(AvatarPhotoContext);
  const linked = usePhoto(photo);
  const source = uri ?? linked;
  // The link that failed, so that a new link is tried again.
  const [broken, setBroken] = useState<string | null>(null);
  // The chat list's row circle is 48 dp, which has no size token of its own (M14).
  const dp = theme.size[SIZE[size]] + (size === 'row' ? theme.space['2'] : 0);
  const { fontSize } = tokens.font.role[INITIALS[size]].android;
  // Medium initials on Android only (issue 1418, system-1); iOS keeps Paper's regular weight.
  const medium = Platform.OS === 'ios' ? undefined : platformFace({ fontWeight: '500' }, 'android');
  if (source !== null && source !== broken) {
    return (
      <PaperAvatar.Image
        source={{ uri: source }}
        size={dp}
        style={{ backgroundColor: theme.colors.primaryContainer }}
        onError={() => setBroken(source)}
        testID={`${testID}-photo`}
        {...hiddenFromAccessibility}
      />
    );
  }
  return (
    <PaperAvatar.Text
      label={initials(name)}
      size={dp}
      color={muted ? theme.colors.onSurfaceVariant : theme.colors.onPrimaryContainer}
      style={{
        backgroundColor: muted ? theme.colors.chatBubbleTheirs : theme.colors.primaryContainer,
      }}
      maxFontSizeMultiplier={INITIALS_CAP}
      labelStyle={[{ lineHeight: dp, fontSize }, medium]}
      testID={testID}
      {...hiddenFromAccessibility}
    />
  );
}
