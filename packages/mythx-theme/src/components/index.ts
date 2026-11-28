export { ThemeSelector, ThemeToggle } from "./ThemeSelector.js";
export {
  Icon,
  ICON_ANIMATION_PRESETS,
  type IconProps,
  type IconSize,
  type IconAnimationPreset,
} from "./Icon.js";
export {
  PixelToast,
  PIXEL_TOAST_VARIANTS,
  type PixelToastProps,
  type PixelToastVariant,
} from "./PixelToast.js";
export {
  Button,
  buttonVariants,
  BUTTON_MOTION_PRESETS,
  type ButtonProps,
  type ButtonMotionPreset,
} from "./Button.js";
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  cardVariants,
  CARD_MOTION_PRESETS,
  type CardProps,
  type CardTitleProps,
  type CardMotionPreset,
} from "./Card.js";
export {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
  DialogClose,
  dialogVariants,
  DIALOG_MOTION_PRESETS,
  type DialogProps,
  type DialogTitleProps,
  type DialogCloseProps,
  type DialogMotionPreset,
} from "./Dialog.js";
export { Badge, type BadgeProps } from "./Badge.js";
export { Input, type InputProps } from "./Input.js";
export { Textarea, type TextareaProps } from "./Textarea.js";
export { Label, type LabelProps } from "./Label.js";
export { Select, type SelectProps } from "./Select.js";
export { Separator, type SeparatorProps } from "./Separator.js";
export { ScrollArea, type ScrollAreaProps } from "./ScrollArea.js";
export { PixelCheckbox, type PixelCheckboxProps } from "./PixelCheckbox.js";
export { PixelSlider, type PixelSliderProps } from "./PixelSlider.js";
export {
  PixelTabs,
  PixelTabPanel,
  type PixelTabsProps,
  type PixelTabDefinition,
  type PixelTabPanelProps,
} from "./PixelTabs.js";
export { Frame, type FrameProps, type FrameVariant } from "./Frame.js";
export { Tooltip, type TooltipProps, type TooltipPlacement } from "./Tooltip.js";
export { Skeleton, SkeletonText, type SkeletonProps, type SkeletonTextProps } from "./Skeleton.js";
export { Popover, type PopoverProps, type PopoverPlacement } from "./Popover.js";
export { DropdownMenu, type DropdownMenuProps, type DropdownMenuItem } from "./DropdownMenu.js";
export {
  Drawer,
  DrawerHeader,
  DrawerTitle,
  DrawerBody,
  DrawerFooter,
  drawerVariants,
  type DrawerProps,
  type DrawerTitleProps,
} from "./Drawer.js";
export { Progress, type ProgressProps, type ProgressVariant } from "./Progress.js";
export { Spinner, type SpinnerProps, type SpinnerSize, type SpinnerVariant } from "./Spinner.js";
export { Chip, type ChipProps, type ChipVariant } from "./Chip.js";
export {
  Avatar,
  AvatarGroup,
  avatarColor,
  type AvatarProps,
  type AvatarGroupProps,
  type AvatarSize,
} from "./Avatar.js";
export { Switch, type SwitchProps, type SwitchSize } from "./Switch.js";
export { Alert, type AlertDensity, type AlertProps, type AlertVariant } from "./Alert.js";
export { Kbd, type KbdProps } from "./Kbd.js";
export { EmptyState, type EmptyStateProps } from "./EmptyState.js";
export { Stat, type StatProps } from "./Stat.js";
export { RadioGroup, type RadioGroupProps, type RadioOption } from "./RadioGroup.js";
export { Toggle, toggleVariants, type ToggleProps } from "./Toggle.js";
export {
  ToggleGroup,
  type ToggleGroupProps,
  type ToggleGroupSingleProps,
  type ToggleGroupMultipleProps,
  type ToggleGroupItem,
} from "./ToggleGroup.js";

/* ─────────────────────────────────────────────────────────────────────
 * Overlays, disclosure, feedback — Batch G2
 * ──────────────────────────────────────────────────────────────────── */
export {
  AlertDialog,
  ConfirmDialog,
  type AlertDialogProps,
  type ConfirmDialogProps,
} from "./AlertDialog.js";
export {
  ToastProvider,
  Toaster,
  useToast,
  type ToastProviderProps,
  type ToasterProps,
  type ToasterPlacement,
  type ToastOptions,
  type ToastRecord,
  type ToastContextValue,
  type ToastVariant,
} from "./Toast.js";
export {
  Collapsible,
  CollapsibleContent,
  type CollapsibleProps,
  type CollapsibleContentProps,
} from "./Collapsible.js";
export { Accordion, type AccordionProps, type AccordionItemDef } from "./Accordion.js";
export { ContextMenu, type ContextMenuProps } from "./ContextMenu.js";
export { Menubar, type MenubarProps, type MenubarMenu } from "./Menubar.js";
export { Breadcrumb, type BreadcrumbProps, type BreadcrumbItem } from "./Breadcrumb.js";
export {
  Pagination,
  paginationRange,
  type PaginationProps,
  type PaginationEntry,
} from "./Pagination.js";

/* ─────────────────────────────────────────────────────────────────────
 * Combobox + Command palette — Batch G4
 * ──────────────────────────────────────────────────────────────────── */
export {
  Combobox,
  type ComboboxProps,
  type ComboboxOption,
  type ComboboxPlacement,
} from "./Combobox.js";
export {
  Command,
  CommandDialog,
  type CommandProps,
  type CommandBaseProps,
  type CommandAccessibleName,
  type CommandItem,
  type CommandDialogProps,
} from "./Command.js";
export { defaultOptionFilter, type OptionFilter } from "./listbox-core.js";

/* ─────────────────────────────────────────────────────────────────────
 * Domain primitives (TTRPG) — Batch G3
 * ──────────────────────────────────────────────────────────────────── */
export {
  TypewriterText,
  useTypewriter,
  type TypewriterTextProps,
  type UseTypewriterResult,
} from "./TypewriterText.js";
export {
  SegmentClock,
  REDACTED_CLOCK_LABEL,
  type SegmentClockProps,
  type SegmentClockMode,
  type SegmentClockVariant,
} from "./SegmentClock.js";
export {
  OutcomeBadge,
  OUTCOME_TIERS,
  OUTCOME_TIER_IDS,
  isSuccessful,
  isPartialOrBetter,
  type OutcomeBadgeProps,
  type OutcomeTier,
  type OutcomeTierMeta,
  type OutcomeTierAnimation,
} from "./OutcomeBadge.js";
export {
  StakesChips,
  STAKES_POSITIONS,
  STAKES_EFFECTS,
  STAKES_POSITION_COLORS,
  STAKES_POSITION_CHIP_CLASSES,
  STAKES_POSITION_TINTED_CLASSES,
  STAKES_EFFECT_TINTED_CLASSES,
  STAKES_POSITION_LABELS,
  STAKES_EFFECT_LABELS,
  formatStakesTest,
  type StakesChipsProps,
  type StakesDisplay,
  type StakesPosition,
  type StakesEffect,
} from "./StakesChips.js";
export {
  ConditionBadge,
  ConditionList,
  CONDITION_POLARITIES,
  CONDITION_POLARITY_BY_NAME,
  CONDITION_POLARITY_TOKENS,
  CONDITION_POLARITY_CLASSES,
  getConditionPolarity,
  conditionAccessibleName,
  type ConditionBadgeProps,
  type ConditionBadgeSize,
  type ConditionListProps,
  type ConditionPolarity,
} from "./ConditionBadge.js";
export { GrainVignette, type GrainVignetteProps } from "./GrainVignette.js";
// Re-homed for domain primitives: framer-free matchMedia hook (also exported
// from /motion for backwards compatibility).
export { useReducedMotion, getReducedMotionPreference } from "../motion/hooks/useReducedMotion.js";
// The shared modal focus trap (one stack with Dialog/AlertDialog), exported
// so docked non-modal surfaces (the frame's DecisionPanel) contain Tab on the
// same stack instead of growing a second trap.
export { useFocusTrap } from "./focus-trap.js";
export {
  ItemSlot,
  DEFAULT_ITEM_ICON,
  ITEM_SLOT_RARITIES,
  ITEM_SLOT_RARITY_TOKENS,
  ITEM_SLOT_RARITY_BORDER_CLASSES,
  itemSlotAccessibleName,
  type ItemSlotProps,
  type ItemSlotItem,
  type ItemSlotRarity,
  type ItemSlotSize,
} from "./ItemSlot.js";
export {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TABLE_CELL_PADDING,
  type TableProps,
  type TableDensity,
  type TableHeadProps,
  type TableBodyProps,
  type TableRowProps,
  type TableHeaderCellProps,
  type TableCellProps,
} from "./Table.js";
export { Field, type FieldProps } from "./Field.js";
export {
  DieFace,
  DIE_FACE_TONE_CLASSES,
  DIE_FACE_TUMBLE_STEPS,
  DIE_FACE_STEP_MS,
  dieFaceTumbleValue,
  type DieFaceProps,
  type DieFaceTone,
  type DieFaceSize,
} from "./DieFace.js";
