// The `ui` barrel (07 §5): screens take every component from here, never from react-native-paper or the icon
// set (the lint rails of packages/config/eslint.js). The wrappers join it step by step in B05b.
export { ActionBar, type ActionBarProps, type BarAction } from './ActionBar';
export { AppButton, type AppButtonProps, type ButtonSize, type ButtonVariant } from './AppButton';
export { AppIcon, type AppIconProps, type IconColour } from './AppIcon';
export { AppIconButton, type AppIconButtonProps } from './AppIconButton';
export { AppProgress, type AppProgressProps } from './AppProgress';
export { AppSnackbar, type AppSnackbarProps, type SnackbarAction } from './AppSnackbar';
export { AppTabs } from './AppTabs';
export { AppText, type AppTextProps, type TextRole } from './AppText';
export { AppTextField, type AppTextFieldProps } from './AppTextField';
export { AttestationItem, type AttestationItemProps } from './AttestationItem';
export {
  AttributionControl,
  OSM_COPYRIGHT_URL,
  type AttributionControlProps,
} from './AttributionControl';
export { Avatar, initials, type AvatarProps } from './Avatar';
export {
  CampusPicker,
  RECENT_CAMPUSES_MAX,
  searchCampuses,
  type CampusOption,
  type CampusPickerProps,
} from './CampusPicker';
export { Card, type CardProps } from './Card';
export { ChatBubble, type ChatBubbleProps, type MessageState } from './ChatBubble';
export { CHAT_MAX, ChatComposer, type ChatComposerProps } from './ChatComposer';
export { ConfirmSheet, type ConfirmSheetProps, type SheetAction } from './ConfirmSheet';
export { MandatorySheet, type MandatorySheetProps } from './MandatorySheet';
export { COUNT_MAX, CountBadge, type CountBadgeProps } from './CountBadge';
export { DateChips, type DateChipsProps } from './DateChips';
export { EmptyState, type EmptyStateProps, type StateAction } from './EmptyState';
export { EnvRibbon, type EnvRibbonProps } from './EnvRibbon';
export { ErrorState, type ErrorStateProps } from './ErrorState';
export { IconTile, type IconTileProps } from './IconTile';
export { ListRow, type ListRowProps } from './ListRow';
export { NotificationRow, type NotificationRowProps } from './NotificationRow';
export { MapControls, type MapControlsProps } from './MapControls';
export { MapUnavailable, type MapUnavailableProps } from './MapUnavailable';
export { NOTE_MAX, NoteField, type NoteFieldProps } from './NoteField';
export { OfflineBanner, type OfflineBannerProps } from './OfflineBanner';
export { PermissionState, type PermissionKind, type PermissionStateProps } from './PermissionState';
export { QuickReplies, type QuickRepliesProps, type QuickReply } from './QuickReplies';
export { RouteCard, type RouteCardProps, type TripDirection } from './RouteCard';
export { SEATS_MAX, SEATS_MIN, SeatStepper, type SeatStepperProps } from './SeatStepper';
export { ModalSheet, type ModalSheetProps } from './ModalSheet';
export { SheetHost } from './SheetHost';
export { SmallTopBar, type SmallTopBarProps } from './SmallTopBar';
export { Skeleton, type SkeletonProps } from './Skeleton';
export { StatusChip, type StatusChipProps, type StatusInk, type StatusVisual } from './StatusChip';
export {
  StatusStrip,
  type StatusStripProps,
  type StripAction,
  type StripKind,
} from './StatusStrip';
export { StopList, type StopEntry, type StopListProps, type StopStatus } from './StopList';
export { NO_COUNTS, type TabCounts, type TabIcon } from './tab-spec';
export { SwitchRow, type SwitchRowProps } from './SwitchRow';
export { TimeField, type TimeFieldProps } from './TimeField';
export { ToggleChip, type ToggleChipProps } from './ToggleChip';
export { breakAfterHyphens, STACK_AT, TripCard, type TripCardProps } from './TripCard';
export { TripRow, type TripRowProps } from './TripRow';
export { VerifiedBadge, type VerifiedBadgeProps } from './VerifiedBadge';
export { Divider, type DividerProps } from './Divider';
export { PersonRow, type PersonRowProps } from './PersonRow';
export { SectionHeader, type SectionHeaderProps } from './SectionHeader';
export { WhereToCard, type WhereToCardProps } from './WhereToCard';
export { IconToggle, type IconToggleProps } from './IconToggle';
export { StarPicker, type StarPickerProps } from './StarPicker';
export { useAnnounce } from './useAnnounce';
export { RadioRow, type RadioRowProps } from './RadioRow';
export { DropdownField, type DropdownFieldProps } from './DropdownField';
