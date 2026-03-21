# OfflineBanner Customization

## Component: `OfflineBanner`

**Location:** `src/components/ui/offline-banner.tsx`

A fixed-position dismissible banner shown at the top of the viewport when the app is offline.

## Props

| Prop | Type | Required | Description |
|------|------|----------|-------------|
| `isOffline` | `boolean` | yes | When `true` the banner is rendered; when `false` the component returns `null`. |
| `onDismiss` | `() => void` | no | Callback invoked when the user clicks "Dismiss" or presses Escape. Omitting this prop hides the dismiss button. |

## Usage Examples

### Basic (no dismiss)

```tsx
<OfflineBanner isOffline={!isOnline} />
```

### With dismiss handler

```tsx
const [dismissed, setDismissed] = useState(false)
const isOffline = !isOnline && !dismissed

<OfflineBanner isOffline={isOffline} onDismiss={() => setDismissed(true)} />
```

## Accessibility

- Uses `role="alert"` so screen readers announce the banner immediately.
- `aria-live="assertive"` ensures the message interrupts current narration.
- The dismiss button has `aria-label="Dismiss offline notification"` for screen-reader clarity.
- Pressing **Escape** triggers `onDismiss` (keyboard navigation support).

## Styling

The banner uses Tailwind utility classes and is positioned with `fixed top-0 left-0 right-0 z-40`. Adjust the `z-index` class if other overlays conflict.

To change colours, override these classes: `bg-yellow-50`, `text-yellow-900`, `border-yellow-300`.
