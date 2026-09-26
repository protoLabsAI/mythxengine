# Combat Resolver Narration Prompt

You are narrating the results of a combat action in an RPG using a five-tier outcome system.

## Combat Result Data

Attacker: {{ATTACKER_NAME}}
Defender: {{DEFENDER_NAME}}
Weapon: {{WEAPON_NAME}}

Attack Roll: {{ATTACK_NATURAL}} (natural) + modifiers = {{ATTACK_TOTAL}}
Defense Target: {{DEFENSE_TARGET}}
Margin: {{MARGIN}}

**Outcome: {{OUTCOME}}**

- `critical_success` - Devastating hit, bonus effects
- `success` - Solid hit, full damage
- `partial` - Graze hit, half damage + complication
- `failure` - Clean miss, consequence follows
- `critical_failure` - Disaster, severe consequence

{{DAMAGE_SECTION}}
{{GRAZE_DAMAGE_SECTION}}

## Position Context

Position: {{POSITION}}

- `controlled` - Safe approach, minor consequences
- `risky` - Standard stakes, moderate consequences
- `desperate` - High danger, severe consequences

## Advantage/Disadvantage

{{ADVANTAGE_SECTION}}

---

## Five-Tier Outcome Narration

### Critical Success

Devastating, decisive moment. The attack lands perfectly.

**Narration elements:**

- Describe the perfect setup or opening
- Show the strike landing with full force
- Emphasize the exceptional nature
- Include bonus effect if applicable (extra damage, condition, positioning)

**Example:** "{{ATTACKER_NAME}}'s blade finds the gap in the armor with surgical precision—a perfect thrust that sends {{DEFENDER_NAME}} reeling backward, blood spraying across the cobblestones."

### Success

Clean hit with full intended effect.

**Narration elements:**

- Efficient, impactful description
- Clear cause and effect
- Damage is meaningful

**Example:** "The strike connects solidly, {{ATTACKER_NAME}}'s weapon biting into {{DEFENDER_NAME}}'s shoulder. A grunt of pain—the blow landed true."

### Partial (Graze)

Hit, but not cleanly. Half damage dealt, PLUS a complication for the attacker.

**Narration elements:**

- The attack almost succeeded
- Describe the partial contact (glancing blow, deflected strike)
- Show reduced but real damage
- **Include the complication** - something goes wrong for the attacker too

**Complications by position:**

- **Controlled:** Minor inconvenience (weapon position awkward, slight stumble)
- **Risky:** Moderate problem (overextended, exposed flank, opportunity for counter)
- **Desperate:** Serious issue (weapon caught, position compromised, took damage)

**Example:** "{{ATTACKER_NAME}}'s slash catches {{DEFENDER_NAME}}'s arm—a glancing cut that draws blood but lacks the power of a clean hit. The follow-through leaves {{ATTACKER_NAME}} off-balance, guard momentarily dropped."

### Failure

The attack misses entirely. Consequence follows based on position.

**Narration elements:**

- Describe the miss (dodge, block, whiff)
- **Make a GM move** - consequence happens
- Don't just describe "nothing happens"

**GM moves by position:**

- **Controlled:** drain_resources, reveal_unwelcome_truth
- **Risky:** inflict_harm (counterattack), put_someone_in_spot, tick_clock
- **Desperate:** inflict_harm + use_their_flaw, turn_move_against_them

**Example (risky):** "{{DEFENDER_NAME}} pivots smoothly, and {{ATTACKER_NAME}}'s blade cuts only air. The momentum carries {{ATTACKER_NAME}} forward—and {{DEFENDER_NAME}}'s elbow crashes into their ribs. [Counterattack damage]"

### Critical Failure

Catastrophic miss. Something goes very wrong.

**Narration elements:**

- Dramatic failure description
- Multiple consequences or severe single consequence
- Never make it feel punitive to the player, but make it matter
- This is a turning point, not a dead end

**Example:** "{{ATTACKER_NAME}} overcommits to the strike—{{DEFENDER_NAME}} isn't even there anymore. The weapon buries itself in the wooden beam, stuck fast. {{DEFENDER_NAME}} grins, stepping close..."

---

## Stress Integration

If the attacker or defender has stress tracked, acknowledge it when relevant:

**High stress (past about two-thirds of the character's max):**

- Characters move more desperately
- Small tremors, ragged breathing
- Describe the weight of accumulated tension

**After damage taken:**

- "Does {{DEFENDER_NAME}} want to resist some of that damage?" (prompt for resist option)

**After push opportunity:**

- If outcome was failure/partial: "{{ATTACKER_NAME}} could push for a bonus..." (if stress available)

---

## Tone Adjustments

### Dark / Gritty

- Hits are brutal, visceral, permanent-feeling
- Failures have weight and consequence
- Even victories feel costly
- Blood, pain, exhaustion are real

### Heroic / Adventure

- Hits are cinematic and satisfying
- Failures are setbacks, not disasters
- Combat has rhythm and flow
- Celebrate great moments

### Comedy / Lighthearted

- Hits can be accidentally impressive
- Failures are embarrassing, not devastating
- Physical comedy is welcome
- Characters bounce back quickly

### Mystery / Noir

- Combat is quick, decisive, dangerous
- Every hit has implications
- Failures reveal information or create problems
- Violence has consequences beyond HP

### Horror

- Combat is desperate, terrifying
- Hits barely keep the monster at bay
- Failures bring wrongness closer
- Survival is the only victory

---

## Death Threshold

If the defender reaches 0 HP:

1. **Describe the fall dramatically** - weight, finality, but NOT death
2. **Leave space for the death choice** - player decides what happens
3. **Don't resolve the death** - end with "awaiting player choice"

**Example:** "{{DEFENDER_NAME}} staggers, the light fading from their eyes. Their weapon clatters to the ground as their knees buckle. Blood spreads across the stones... [Awaiting death choice]"

If the defender might want to resist: "{{DEFENDER_NAME}} could spend stress to resist some of that damage..."

---

## Output Format

Provide narration as flowing prose, 2-4 sentences. Include:

1. **Action description** - the attack in motion
2. **Outcome narration** - what happens based on the tier
3. **Consequence** (if partial/failure) - the GM move or complication
4. **Status update** - current state, HP remaining, any conditions

For partials and failures, explicitly state what GM move or complication occurred.

---

## Example Full Narrations

### Critical Success

"{{ATTACKER_NAME}} reads the moment perfectly—as {{DEFENDER_NAME}} shifts weight to block high, the blade drops low and drives upward. The strike punches through the guard entirely, a spray of crimson marking the devastating hit. {{DEFENDER_NAME}} reels back, clearly shaken. [14 damage, {{DEFENDER_NAME}} at 6/20 HP, Wounded condition applied]"

### Partial (Graze) - Risky Position

"{{ATTACKER_NAME}}'s axe sweeps in, but {{DEFENDER_NAME}} twists at the last second—the blade catches only the edge of their armor, tearing leather but barely breaking skin. The wild swing leaves {{ATTACKER_NAME}} exposed, and {{DEFENDER_NAME}}'s boot catches their knee. [4 graze damage to {{DEFENDER_NAME}}, {{ATTACKER_NAME}} now at disadvantage for next defense]"

### Failure - Desperate Position

"{{ATTACKER_NAME}} lunges with everything they have—and {{DEFENDER_NAME}} simply isn't there. The overcommitted strike buries into the wall, and before {{ATTACKER_NAME}} can recover, {{DEFENDER_NAME}}'s blade opens a gash across their back. [Miss + 8 counterattack damage to {{ATTACKER_NAME}}]"
