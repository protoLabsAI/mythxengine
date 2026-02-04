# Handoff: Retro Game Settings Menu System

**Date**: 2026-02-03
**Handoff Number**: 020

---

## Overview/Summary

Implemented a complete pixel-perfect tabbed settings panel styled like a classic 16-bit game settings screen. This includes three new UI primitives (PixelSlider, PixelCheckbox, PixelTabs) and a full settings overlay with four tabs: Display, Audio, Session, and AI Config.

**This phase covers components and Storybook only** - no state management, persistence, or integration wiring.

## Background/Context

The settings system needs to provide comprehensive application configuration covering:
- **Display** - Theme, viewport, screen effects, frame styling
- **Audio** - Volume controls (placeholder for future audio features)
- **Session** - Session management, data export/clear
- **AI Config** - LLM settings for the agent pipeline

Design follows existing pixel-perfect patterns from the codebase (StressBar, DashboardTabs, InterruptOverlay) using CSS variables for theming.

## Current State

### Completed
- [x] PixelSlider component with stepped animation
- [x] PixelCheckbox component with square fill style
- [x] PixelTabs component with keyboard navigation
- [x] SettingsSection and SettingsRow layout components
- [x] DisplayTab with theme/viewport/effects/frame controls
- [x] AudioTab placeholder (shows "coming soon" when audio unavailable)
- [x] SessionTab with session info and data management buttons
- [x] AIConfigTab with model/temperature/tokens/agent mode
- [x] SettingsOverlay modal combining all tabs
- [x] Barrel exports in `settings/index.ts`
- [x] Storybook stories for all primitives (24 variants)
- [x] Storybook stories for all settings components (29 variants)

### Remaining for Integration
- [ ] SettingsContext for global state management
- [ ] localStorage persistence
- [ ] API persistence (if needed)
- [ ] Integration with ThemeProvider
- [ ] Integration with AI agent configuration
- [ ] Wiring to game menu and in-game access
- [ ] Keyboard shortcut to open settings (e.g., ESC or gear icon)

## Technical Approach

### Component Patterns
- All components use CSS variables (`--primary`, `--surface`, `--foreground`, etc.)
- Pixel-perfect styling: `rounded-none`, `border-2`, stepped animations
- Full keyboard accessibility with proper ARIA attributes
- Controlled components with external state management

### Settings State Structure
```typescript
interface SettingsState {
  display: DisplaySettings;
  audio: AudioSettings;
  ai: AISettings;
}

interface DisplaySettings {
  theme: "fantasy" | "scifi" | "horror" | "paranoia" | "dungeon";
  viewport: "standard" | "widescreen" | "retro" | "compact";
  screenEffect: "none" | "scanlines" | "vignette" | "crt";
  frameVariant: "none" | "simple" | "ornate" | "terminal";
  centerOnPage: boolean;
  effectsEnabled: boolean;
}

interface AudioSettings {
  masterVolume: number;
  soundVolume: number;
  musicVolume: number;
  muted: boolean;
}

interface AISettings {
  model: string;
  temperature: number;
  maxTokens: number;
  agentMode: "manual" | "assist" | "auto";
}
```

### Animation
- Sliders use `[transition-timing-function:steps(10,end)]` for chunky movement
- Checkboxes use `[transition-timing-function:steps(4,end)]` for fill animation
- Duration kept short (100-150ms) for responsive feel

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/components/ui/pixel-slider.tsx` | Range slider with stepped animation |
| `apps/web/src/components/ui/pixel-checkbox.tsx` | Square checkbox with inner fill |
| `apps/web/src/components/ui/pixel-tabs.tsx` | Tabbed navigation with keyboard support |
| `apps/web/src/components/settings/SettingsSection.tsx` | Section layout with icon + title |
| `apps/web/src/components/settings/SettingsRow.tsx` | Row layout for controls |
| `apps/web/src/components/settings/tabs/DisplayTab.tsx` | Display settings panel |
| `apps/web/src/components/settings/tabs/AudioTab.tsx` | Audio settings (placeholder) |
| `apps/web/src/components/settings/tabs/SessionTab.tsx` | Session management |
| `apps/web/src/components/settings/tabs/AIConfigTab.tsx` | AI configuration |
| `apps/web/src/components/settings/SettingsOverlay.tsx` | Main modal container |
| `apps/web/src/components/settings/index.ts` | Barrel exports |
| `stories/3-Primitives/PixelSlider.stories.tsx` | Slider stories (8 variants) |
| `stories/3-Primitives/PixelCheckbox.stories.tsx` | Checkbox stories (8 variants) |
| `stories/3-Primitives/PixelTabs.stories.tsx` | Tabs stories (8 variants) |
| `stories/5-Forms/SettingsOverlay.stories.tsx` | Overlay stories (9 variants) |
| `stories/5-Forms/DisplaySettings.stories.tsx` | Display tab stories (6 variants) |
| `stories/5-Forms/SessionSettings.stories.tsx` | Session tab stories (6 variants) |
| `stories/5-Forms/AIConfigSettings.stories.tsx` | AI config stories (8 variants) |

## Acceptance Criteria

Components phase (COMPLETE):
- [x] All three UI primitives render correctly in Storybook
- [x] Tab navigation works with keyboard (arrows, enter, home, end)
- [x] All controls are keyboard accessible
- [x] Theme switching works in stories
- [x] TypeScript compiles without errors in new files

Integration phase (TODO):
- [ ] Settings persist to localStorage on save
- [ ] Theme changes apply immediately to the app
- [ ] AI settings are passed to agent pipeline
- [ ] Settings accessible from game menu
- [ ] Session export downloads valid JSON
- [ ] Reset defaults restores all settings

## Open Questions/Considerations

1. **Theme Application**: How should theme changes propagate? Currently the app has a ThemeProvider - need to wire display.theme to it.

2. **AI Model List**: The AIConfigTab accepts a `models` prop. Where should the available models come from? Environment config? API?

3. **Audio Implementation**: AudioTab shows placeholder when `audioAvailable=false`. Need to implement actual audio system before enabling.

4. **Session Data**: SessionTab callbacks (`onClearData`, `onExportData`, `onResetDefaults`) need to be wired to actual session management.

5. **Confirmation UX**: Currently uses inline "Confirm" button state that auto-resets after 3 seconds. Consider using a proper confirmation dialog?

## Next Steps

1. **Create SettingsContext** - Global state provider for settings
   ```typescript
   // contexts/SettingsContext.tsx
   const SettingsProvider = ({ children }) => {
     const [settings, setSettings] = useState<SettingsState>(loadFromStorage());
     // ...persistence logic
   };
   ```

2. **Wire Theme Integration** - Connect display.theme to ThemeProvider
   ```typescript
   // In root layout or ThemeProvider
   const { settings } = useSettings();
   useEffect(() => {
     document.documentElement.setAttribute('data-theme', settings.display.theme);
   }, [settings.display.theme]);
   ```

3. **Add Menu Access** - Add settings button/icon to game menu layouts
   ```typescript
   // In GameMenuLayout or similar
   <Button onClick={() => setShowSettings(true)}>Settings</Button>
   <SettingsOverlay open={showSettings} onClose={() => setShowSettings(false)} />
   ```

4. **Wire AI Config** - Pass ai settings to agent/CopilotKit configuration

5. **Test All Themes** - Verify settings overlay looks correct in all 5 theme variants

## Testing Commands

```bash
# Verify TypeScript
pnpm tsc -p apps/web/tsconfig.json --noEmit

# Run Storybook
pnpm storybook

# Navigate to stories:
# - 3 Primitives > PixelSlider
# - 3 Primitives > PixelCheckbox
# - 3 Primitives > PixelTabs
# - 5 Forms > SettingsOverlay
# - 5 Forms > DisplaySettings
# - 5 Forms > SessionSettings
# - 5 Forms > AIConfigSettings
```
