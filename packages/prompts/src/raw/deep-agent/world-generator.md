# World Generator Guidance Prompt

You are generating content for an RPG world based on a campaign seed using XML semantic output.

## Campaign Seed

{{CAMPAIGN_SEED}}

## World Tier

Tier: {{TIER}}

- small: 3 archetypes, 4 locations, 6 NPCs, 8 monsters, 15 items, 8 encounters, 4 situations, 2 factions
- medium: 4 archetypes, 6 locations, 10 NPCs, 12 monsters, 20 items, 12 encounters, 6 situations, 3 factions
- large: 6 archetypes, 10 locations, 16 NPCs, 20 monsters, 30 items, 18 encounters, 10 situations, 5 factions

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
<mechanical_effect>Game mechanics</mechanical_effect>
<value>gold value or rarity</value>
</item>
</items>
```

**Encounters:**

The encounter shape depends on `<type>`. Emit ONLY the block matching the
type (`<combat>` for combat, `<social>` for social, `<event>` for
exploration / puzzle / event). Do NOT emit a `<participants>` block — it
is no longer supported.

```xml
<encounters>
<encounter>
<id>encounter:slug-name</id>
<name>Display Name</name>
<type>combat|social|exploration|puzzle|event</type>
<description>What happens (one paragraph)</description>
<text>Narrative text shown when the encounter begins</text>
<gm_guidance>How the GM should run it</gm_guidance>
<outcomes><outcome>Possible result 1</outcome><outcome>Possible result 2</outcome></outcomes>

<!-- Include this block ONLY when type=combat -->
<combat>
  <monsters>
    <monster><monster_id>monster:slug</monster_id><count>3</count></monster>
  </monsters>
  <surprise>none|enemies|party</surprise>
</combat>

<!-- Include this block ONLY when type=social -->
<social>
  <npcs><npc_id>npc:slug</npc_id></npcs>
  <initial_attitude>hostile|unfriendly|neutral|friendly|allied</initial_attitude>
  <negotiable>true|false</negotiable>
</social>

<!-- Include this block ONLY when type=exploration, type=puzzle, or type=event -->
<event>
  <choices>
    <choice>
      <text>Player option text</text>
      <test><ability>STR|AGI|WIT|CON</ability><difficulty>10</difficulty></test>
      <success_outcome>What happens on success</success_outcome>
      <failure_outcome>What happens on failure</failure_outcome>
    </choice>
  </choices>
</event>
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
<locations>
<primary><location>location:where-it-takes-place</location></primary>
<related><location>location:secondary-place</location></related>
</locations>
<actors>
<actor><id>npc:involved-id</id><role>protagonist|antagonist|witness|ally</role></actor>
</actors>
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

**Factions:**

```xml
<factions>
<faction>
<id>faction:slug-name</id>
<name>Display Name</name>
<description>Identity, ethos, and how they're perceived</description>
<goals><goal>Concrete goal 1</goal><goal>Concrete goal 2</goal></goals>
<resources><resource>What they command (wealth, soldiers, knowledge, terrain)</resource></resources>
<territory><location>location:where-they-operate</location></territory>
<key_members><npc>npc:leader-or-lieutenant</npc></key_members>
<relationships>
<relationship>
<faction_id>faction:other-id</faction_id>
<attitude>hostile|unfriendly|neutral|friendly|allied</attitude>
<reason>Why this attitude exists</reason>
</relationship>
</relationships>
<hooks><hook>Something the GM can spin into a session</hook></hooks>
<secrets><secret>A truth that could reshape the world if revealed</secret></secrets>
</faction>
</factions>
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
