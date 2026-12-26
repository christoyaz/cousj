// The names of the twelve colours and the eight categories, as literal keys (05 §13.2).
import { type VehicleCategory, type VehicleColour } from '@cousj/api-client';
import { tk } from '@cousj/i18n';

export const COLOUR_KEYS = {
  white: tk('vehicles.colour.white'),
  black: tk('vehicles.colour.black'),
  silver: tk('vehicles.colour.silver'),
  grey: tk('vehicles.colour.grey'),
  blue: tk('vehicles.colour.blue'),
  red: tk('vehicles.colour.red'),
  green: tk('vehicles.colour.green'),
  beige: tk('vehicles.colour.beige'),
  brown: tk('vehicles.colour.brown'),
  yellow: tk('vehicles.colour.yellow'),
  orange: tk('vehicles.colour.orange'),
  other: tk('vehicles.colour.other'),
} as const satisfies Record<VehicleColour, string>;

export const CATEGORY_KEYS = {
  small_city: tk('vehicles.category.small_city'),
  compact: tk('vehicles.category.compact'),
  family_sedan: tk('vehicles.category.family_sedan'),
  compact_suv: tk('vehicles.category.compact_suv'),
  pickup: tk('vehicles.category.pickup'),
  large_suv: tk('vehicles.category.large_suv'),
  hybrid: tk('vehicles.category.hybrid'),
  electric: tk('vehicles.category.electric'),
} as const satisfies Record<VehicleCategory, string>;
