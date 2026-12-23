import { render, screen } from '@testing-library/react-native';
import { Text, TextInput, View } from 'react-native';

import { renderedTexts } from '../pseudo-harvest';

it('reads lines and accessible names, and marks what a line limit holds', async () => {
  const [card, leaving, name, time, field] = [
    'Your trip',
    'Leaving soon',
    'Maya',
    '07:45',
    'Message',
  ];
  await render(
    <View accessibilityLabel={card}>
      <Text numberOfLines={1}>
        <Text>{leaving}</Text>
      </Text>
      <Text>
        {name}
        {time}
      </Text>
      <TextInput placeholder={field} />
    </View>,
  );
  const read = renderedTexts(screen.toJSON());
  expect(read.map((entry) => entry.text)).toEqual([card, leaving, `${name}${time}`, field]);
  expect(read.filter((entry) => entry.clip).map((entry) => entry.text)).toEqual([leaving]);
});
