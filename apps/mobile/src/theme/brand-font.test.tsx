// The brand font (07 §3.3, S-UI-1): Inter ExtraBold for the brand headlines, loaded at start-up. Until it has
// loaded, or when it cannot load, the headline is drawn in the phone's own font, so text never disappears.
import { tokens } from '@cousj/design-tokens';
import { renderHook } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { BRAND_FONT, useBrandStyle } from './brand-font';

const loading = (loaded: boolean, error: Error | null = null) =>
  jest.mocked(useFonts).mockReturnValue([loaded, error]);

describe('useBrandStyle (07 §3.3)', () => {
  it('loads the one embedded weight under its family name', async () => {
    loading(false);
    await renderHook(() => useBrandStyle('headline'));
    expect(jest.mocked(useFonts).mock.calls[0]?.[0]).toHaveProperty(BRAND_FONT);
    expect(BRAND_FONT).toBe('Inter_800ExtraBold');
  });

  it.each(['display', 'headline'] as const)(
    '%s: Inter once loaded, its weight left to the file',
    async (kind) => {
      loading(true);
      const { result } = await renderHook(() => useBrandStyle(kind));
      expect(result.current).toEqual({
        ...tokens.font.brand[kind],
        fontFamily: BRAND_FONT,
        fontWeight: 'normal',
      });
    },
  );

  it.each([
    ['still loading', null],
    ['failed', new Error('no file')],
  ])('%s: the phone font at weight 800, with no family named', async (_name, error) => {
    loading(false, error);
    const { result } = await renderHook(() => useBrandStyle('headline'));
    expect(result.current).toEqual(tokens.font.brand.headline);
    expect(result.current).not.toHaveProperty('fontFamily');
  });
});
