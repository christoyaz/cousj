// A trip group's stacked initials (05 M14, M71): up to three of the others, overlapping, each next one on top
// of the end of the one before, so the first is underneath. Decorative, as Avatar is: the title beside it says what the group is.
import { View } from 'react-native';
import { useAppTheme } from '../../../theme/theme';
import { Avatar } from '../../../ui';

const SHOWN = 3;

export function StackedAvatars({ names }: { names: readonly string[] }) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row' }} testID="stacked-avatars">
      {names.slice(0, SHOWN).map((name, index) => (
        <View
          // Two members may share a name.
          key={`${String(index)}-${name}`}
          style={{ marginStart: index === 0 ? theme.space['0'] : -theme.space['4'] }}
        >
          <Avatar name={name} size="sm" />
        </View>
      ))}
    </View>
  );
}
