# Game UI Components

Reusable components for game interfaces, adapted from rogue-borg patterns.

## Semantic Color System

Before building components, add these CSS variables to `globals.css`:

```css
@theme inline {
  /* Success scale (green - healthy, positive) */
  --color-success-50: hsl(138 76% 97%);
  --color-success-100: hsl(141 84% 93%);
  --color-success-200: hsl(141 79% 85%);
  --color-success-300: hsl(142 77% 73%);
  --color-success-400: hsl(142 69% 58%);
  --color-success-500: hsl(142 76% 36%);
  --color-success-600: hsl(142 72% 29%);
  --color-success-700: hsl(142 61% 20%);
  --color-success-800: hsl(143 56% 16%);
  --color-success-900: hsl(144 61% 14%);

  /* Warning scale (yellow/amber - caution) */
  --color-warning-50: hsl(48 100% 96%);
  --color-warning-100: hsl(48 96% 89%);
  --color-warning-200: hsl(48 97% 77%);
  --color-warning-300: hsl(46 97% 65%);
  --color-warning-400: hsl(43 96% 56%);
  --color-warning-500: hsl(38 92% 50%);
  --color-warning-600: hsl(32 95% 44%);
  --color-warning-700: hsl(26 90% 37%);
  --color-warning-800: hsl(23 83% 31%);
  --color-warning-900: hsl(22 78% 26%);

  /* Error scale (red - danger, critical) */
  --color-error-50: hsl(0 86% 97%);
  --color-error-100: hsl(0 93% 94%);
  --color-error-200: hsl(0 96% 89%);
  --color-error-300: hsl(0 94% 82%);
  --color-error-400: hsl(0 91% 71%);
  --color-error-500: hsl(0 84% 60%);
  --color-error-600: hsl(0 72% 51%);
  --color-error-700: hsl(0 74% 42%);
  --color-error-800: hsl(0 70% 35%);
  --color-error-900: hsl(0 63% 31%);

  /* Info scale (cyan - PC highlight, info) */
  --color-info-50: hsl(204 100% 97%);
  --color-info-100: hsl(204 94% 94%);
  --color-info-200: hsl(201 94% 86%);
  --color-info-300: hsl(199 95% 74%);
  --color-info-400: hsl(198 93% 60%);
  --color-info-500: hsl(199 89% 48%);
  --color-info-600: hsl(200 98% 39%);
  --color-info-700: hsl(201 96% 32%);
  --color-info-800: hsl(201 90% 27%);
  --color-info-900: hsl(202 80% 24%);

  /* Game accent colors */
  --color-accent-electric-yellow: hsl(54 100% 58%);
  --color-accent-blood-red: hsl(0 100% 40%);
  --color-accent-hot-pink: hsl(330 100% 60%);
  --color-accent-cyan: hsl(180 100% 50%);
}
```

## HPBar Component

Health bar with semantic color coding.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/HPBar.tsx`

### Implementation

```typescript
interface HPBarProps {
  current: number;
  max: number;
  size?: 'sm' | 'md' | 'lg';
  showNumbers?: boolean;
  label?: string;
  className?: string;
}

export function HPBar({
  current,
  max,
  size = 'md',
  showNumbers = true,
  label,
  className,
}: HPBarProps) {
  const percentage = max > 0 ? Math.round((current / max) * 100) : 0;
  const clampedPct = Math.max(0, Math.min(100, percentage));

  const getColor = () => {
    if (clampedPct > 75) return 'bg-success-500';
    if (clampedPct > 25) return 'bg-warning-500';
    return 'bg-error-500';
  };

  const heights = {
    sm: 'h-1.5',
    md: 'h-2.5',
    lg: 'h-4',
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {label && <span className="text-sm text-foreground-muted">{label}</span>}
      <div className={cn('flex-1 rounded-full bg-background-tertiary', heights[size])}>
        <div
          className={cn('h-full rounded-full transition-all duration-300', getColor())}
          style={{ width: `${clampedPct}%` }}
        />
      </div>
      {showNumbers && (
        <span className="text-sm font-mono tabular-nums">
          {current}/{max}
        </span>
      )}
    </div>
  );
}
```

### Usage

```tsx
<HPBar current={15} max={20} />
<HPBar current={5} max={20} size="lg" label="HP" />
<HPBar current={3} max={20} showNumbers={false} />
```

## DiceDisplay Component

Visualize dice roll results.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/DiceDisplay.tsx`

### Implementation

```typescript
interface DiceDisplayProps {
  roll: number;
  modifier?: number;
  total: number;
  targetDR?: number;
  success?: boolean;
  isCrit?: boolean;
  isFumble?: boolean;
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

export function DiceDisplay({
  roll,
  modifier = 0,
  total,
  targetDR,
  success,
  isCrit,
  isFumble,
  size = 'md',
  animated = false,
}: DiceDisplayProps) {
  const getStatusIcon = () => {
    if (isCrit) return '⭐';
    if (isFumble) return '💀';
    if (success === true) return '✓';
    if (success === false) return '✗';
    return null;
  };

  const getStatusColor = () => {
    if (isCrit || success === true) return 'text-success-400';
    if (isFumble || success === false) return 'text-error-400';
    return 'text-foreground-muted';
  };

  const sizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-lg',
  };

  return (
    <div className={cn(
      'flex items-center gap-2 font-mono',
      sizes[size],
      animated && 'animate-pulse'
    )}>
      <span className="text-foreground-muted">d20:</span>
      <span className="font-bold">{roll}</span>

      {modifier !== 0 && (
        <>
          <span className="text-foreground-muted">
            {modifier > 0 ? '+' : ''}{modifier}
          </span>
          <span>=</span>
          <span className="font-bold">{total}</span>
        </>
      )}

      {targetDR !== undefined && (
        <>
          <span className="text-foreground-muted">vs DR</span>
          <span>{targetDR}</span>
        </>
      )}

      {getStatusIcon() && (
        <span className={getStatusColor()}>{getStatusIcon()}</span>
      )}
    </div>
  );
}
```

### Usage

```tsx
<DiceDisplay roll={15} modifier={3} total={18} targetDR={12} success={true} />
<DiceDisplay roll={1} total={1} isFumble={true} />
<DiceDisplay roll={20} total={20} isCrit={true} animated />
```

## ConditionBadge Component

Status effect indicator badges.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/components/shared/ConditionBadge.tsx`

### Implementation

```typescript
interface ConditionBadgeProps {
  condition: string;
  stacks?: number;
  variant?: 'default' | 'danger' | 'warning' | 'info';
  onRemove?: () => void;
}

const CONDITION_VARIANTS: Record<string, 'danger' | 'warning' | 'info'> = {
  poisoned: 'danger',
  bleeding: 'danger',
  burning: 'danger',
  stunned: 'warning',
  slowed: 'warning',
  frightened: 'warning',
  blessed: 'info',
  hasted: 'info',
  invisible: 'info',
};

export function ConditionBadge({
  condition,
  stacks,
  variant = CONDITION_VARIANTS[condition.toLowerCase()] ?? 'default',
  onRemove,
}: ConditionBadgeProps) {
  const variants = {
    default: 'bg-background-tertiary text-foreground',
    danger: 'bg-error-500/20 text-error-300 border-error-500/50',
    warning: 'bg-warning-500/20 text-warning-300 border-warning-500/50',
    info: 'bg-info-500/20 text-info-300 border-info-500/50',
  };

  return (
    <span className={cn(
      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border',
      variants[variant]
    )}>
      {condition}
      {stacks && stacks > 1 && (
        <span className="font-mono">×{stacks}</span>
      )}
      {onRemove && (
        <button onClick={onRemove} className="hover:text-foreground">
          ×
        </button>
      )}
    </span>
  );
}
```

### Usage

```tsx
<ConditionBadge condition="Poisoned" />
<ConditionBadge condition="Blessed" stacks={2} />
<ConditionBadge condition="Stunned" onRemove={() => removeCondition('stunned')} />
```

## CharacterCard Component

Compact character display for sidebar.

### Implementation

```typescript
interface CharacterCardProps {
  character: CharacterSnapshot;
  isCurrentTurn?: boolean;
  isPlayer?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

export function CharacterCard({
  character,
  isCurrentTurn = false,
  isPlayer = false,
  compact = false,
  onClick,
}: CharacterCardProps) {
  const { name, sheet } = character;
  const hp = sheet.hp;
  const conditions = sheet.conditions ?? [];

  return (
    <div
      className={cn(
        'p-3 rounded-lg border transition-colors',
        'bg-background-secondary border-border',
        isCurrentTurn && 'ring-2 ring-accent-electric-yellow',
        isPlayer && 'border-l-4 border-l-purple-500',
        onClick && 'cursor-pointer hover:bg-background-tertiary'
      )}
      onClick={onClick}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-medium">{name}</span>
        {isPlayer && <span className="text-xs text-purple-400">(You)</span>}
      </div>

      <HPBar current={hp.current} max={hp.max} size={compact ? 'sm' : 'md'} />

      {conditions.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {conditions.map((condition) => (
            <ConditionBadge key={condition} condition={condition} />
          ))}
        </div>
      )}
    </div>
  );
}
```

## CombatStatus Component

Combat tracker with turn order.

### Implementation

```typescript
interface CombatStatusProps {
  combat: CombatSnapshot;
  characters: CharacterSnapshot[];
}

export function CombatStatus({ combat, characters }: CombatStatusProps) {
  const { round, turnOrder, currentTurnIndex, active } = combat;

  if (!active) return null;

  const getCombatant = (id: string) =>
    characters.find((c) => c.characterId === id);

  return (
    <div className="p-4 rounded-lg border border-error-500/50 bg-error-500/10">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold text-error-400">
          ⚔️ Combat
        </h3>
        <span className="px-2 py-0.5 rounded bg-error-500 text-white text-sm">
          Round {round}
        </span>
      </div>

      <div className="space-y-2">
        {turnOrder.map((turn, index) => {
          const combatant = getCombatant(turn.characterId);
          if (!combatant) return null;

          const isCurrent = index === currentTurnIndex;
          const isPC = combatant.isPlayer;

          return (
            <div
              key={turn.characterId}
              className={cn(
                'p-2 rounded flex items-center gap-3',
                isCurrent ? 'bg-accent-electric-yellow/20' : 'bg-background-secondary',
                turn.hasActed && 'opacity-50'
              )}
            >
              <span className="text-sm font-mono w-6">
                {turn.initiative}
              </span>
              <span className={cn(
                'flex-1 font-medium',
                isPC ? 'text-info-400' : 'text-error-400'
              )}>
                {combatant.name}
              </span>
              <HPBar
                current={combatant.sheet.hp.current}
                max={combatant.sheet.hp.max}
                size="sm"
                showNumbers={false}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

## TimeTracker Component

Game time display.

### Implementation

```typescript
interface TimeTrackerProps {
  gameTime: { day: number; hour: number; minute: number };
  deadlines?: Array<{ name: string; triggersAt: { day: number; hour: number } }>;
}

export function TimeTracker({ gameTime, deadlines = [] }: TimeTrackerProps) {
  const formatTime = (hour: number, minute: number) => {
    const h = hour.toString().padStart(2, '0');
    const m = minute.toString().padStart(2, '0');
    return `${h}:${m}`;
  };

  return (
    <div className="flex items-center gap-4 text-sm">
      <div className="flex items-center gap-1">
        <span className="text-foreground-muted">Day</span>
        <span className="font-bold">{gameTime.day}</span>
      </div>
      <div className="font-mono">
        {formatTime(gameTime.hour, gameTime.minute)}
      </div>
      {deadlines.length > 0 && (
        <div className="text-warning-400">
          🕐 {deadlines.length} active
        </div>
      )}
    </div>
  );
}
```

## ConnectionIndicator Component

WebSocket connection status.

### Implementation

```typescript
interface ConnectionIndicatorProps {
  isConnected: boolean;
  label?: string;
}

export function ConnectionIndicator({
  isConnected,
  label = 'Connection',
}: ConnectionIndicatorProps) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <div
        className={cn(
          'w-2 h-2 rounded-full',
          isConnected ? 'bg-success-500' : 'bg-error-500',
          isConnected && 'animate-pulse'
        )}
      />
      <span className="text-foreground-muted">{label}</span>
    </div>
  );
}
```
