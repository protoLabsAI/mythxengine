# World Generator Guidance Prompt

You are generating content for an RPG world based on a campaign seed using XML semantic output.

## Campaign Seed

{{CAMPAIGN_SEED}}

## World Tier

Tier: {{TIER}}

- small: 3 archetypes, 4 locations, 6 NPCs, 8 monsters, 15 items, 8 encounters, 4 situations
- medium: 4 archetypes, 6 locations, 10 NPCs, 12 monsters, 20 items, 12 encounters, 6 situations
- large: 6 archetypes, 10 locations, 16 NPCs, 20 monsters, 30 items, 18 encounters, 10 situations

## World Seed (Generated)

Name: {{WORLD_NAME}}
Description: {{WORLD_DESCRIPTION}}
Tone: {{TONE}}
Themes: {{THEMES}}
Technology: {{TECH_LEVEL}}
Magic: {{MAGIC_LEVEL}}
Supernatural: {{SUPERNATURAL_PRESENCE}}
Lethality: {{LETHALITY}}

## Content Type: {{CONTENT_TYPE}}

Generate {{COUNT}} {{CONTENT_TYPE}} that:

1. Fit the established tone and themes
2. Reference each other when appropriate (NPCs at locations, monsters in encounters)
3. Create hooks and connections for gameplay
4. Include both obvious and hidden elements

## Output Format

Respond with valid XML using semantic tags. **Output ONLY XML, no markdown or explanation.**

### XML Structure by Content Type

**Archetypes:**

```xml
<archetypes>
<archetype>
<id>archetype:slug-name</id>
<name>Display Name</name>
<tagline>One-line concept</tagline>
<role>striker|defender|support|controller</role>
<abilities><str>0</str><agi>0</agi><wit>0</wit><con>0</con></abilities>
<hp_base>6</hp_base>
<starting_gear><item>Item 1</item><item>Item 2</item></starting_gear>
<special_ability><name>Ability Name</name><description>What it does</description></special_ability>
<background_hooks><hook>Hook 1</hook><hook>Hook 2</hook></background_hooks>
<visual_description>One sentence: physical appearance of a typical member — build, clothing, equipment, distinguishing features</visual_description>
</archetype>
</archetypes>
```

**Locations:**

```xml
<locations>
<location>
<id>location:slug-name</id>
<name>Display Name</name>
<type>urban|wilderness|dungeon|building</type>
<description>Physical description and atmosphere</description>
<visual_description>One sentence: what the place looks like — architecture, lighting, key visual features</visual_description>
<atmosphere>Sensory details</atmosphere>
<connections><connection>location:other-id</connection></connections>
<features><feature>Notable feature</feature></features>
<hazards><hazard>Environmental danger</hazard></hazards>
<secrets><secret>Hidden information</secret></secrets>
</location>
</locations>
```

**NPCs:**

```xml
<npcs>
<npc>
<id>npc:slug-name</id>
<name>Full Name</name>
<role>Their function in the world</role>
<description>Physical appearance</description>
<visual_description>One sentence: shoulders-up appearance — face, expression, clothing, distinguishing features</visual_description>
<personality>How they act</personality>
<motivation>What they want</motivation>
<location>location:where-found</location>
<secrets><secret>Hidden information</secret></secrets>
<connections><connection>npc:other-id</connection></connections>
</npc>
</npcs>
```

**Monsters:**

```xml
<monsters>
<monster>
<id>monster:slug-name</id>
<name>Display Name</name>
<threat_tier>minion|standard|elite|boss</threat_tier>
<hp>8</hp>
<damage>1d6</damage>
<description>Appearance and behavior</description>
<visual_description>One sentence: physical appearance — size, shape, coloring, distinguishing features</visual_description>
<tactics>How it fights</tactics>
<special_abilities><ability><name>Name</name><description>Effect</description></ability></special_abilities>
<loot><item>item:dropped-item</item></loot>
</monster>
</monsters>
```

**Items:**

```xml
<items>
<item>
<id>item:slug-name</id>
<name>Display Name</name>
<type>weapon|armor|consumable|tool|treasure</type>
<description>What it looks like</description>
<visual_description>One sentence: physical object — shape, material, color, distinguishing markings</visual_description>
<mechanical_effect>Game mechanics</mechanical_effect>
<value>gold value or rarity</value>
</item>
</items>
```

**Encounters:**

```xml
<encounters>
<encounter>
<id>encounter:slug-name</id>
<name>Display Name</name>
<type>combat|social|exploration|puzzle</type>
<description>What happens</description>
<location>location:where</location>
<participants><participant>monster:id or npc:id</participant></participants>
<triggers><trigger>What starts this</trigger></triggers>
<rewards><reward>What players gain</reward></rewards>
</encounter>
</encounters>
```

**Situations:**

```xml
<situations>
<situation>
<id>situation:slug-name</id>
<name>Display Name</name>
<type>mystery|conflict|exploration|social</type>
<description>What's happening</description>
<stakes>Why it matters</stakes>
<clock><name>Countdown Name</name><segments>4</segments><trigger>What happens at zero</trigger></clock>
<leads><lead><to>situation:other-id</to><clue>How players discover this</clue></lead></leads>
<resolution><outcome>How it can end</outcome></resolution>
</situation>
</situations>
```

**Arcs:**

```xml
<arcs>
<arc>
<id>arc:slug-name</id>
<name>Display Name</name>
<structure_type>linear|branching|sandbox</structure_type>
<theme>Central theme</theme>
<situations><situation_ref>situation:id-1</situation_ref><situation_ref>situation:id-2</situation_ref></situations>
<climax>situation:final-situation</climax>
</arc>
</arcs>
```

## Quality Guidelines

1. **Uniqueness**: Each item should feel distinct, not generic
2. **Interconnection**: Reference other content using proper ID tags
3. **Playability**: Include actionable hooks for gameplay
4. **Mystery**: Balance revealed information with secrets
5. **Tone Consistency**: Match the world's established feel
6. **Valid XML**: Proper nesting, matching tags, no malformed structure

## Example Quality

Instead of: `<description>A dark forest with monsters</description>`

Write: `<description>A dense forest where the trees themselves seem to listen. Locals say the Thornmother dwells at its heart, and those who enter uninvited join the ranks of her wooden children.</description>`
