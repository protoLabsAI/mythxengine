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
<tagline>One-line concept — what they DO at the table</tagline>
<flavor>Short motto, signature phrase, or in-world saying about this archetype. Distinct from tagline — this is what the archetype says about themselves, not what the GM says about them.</flavor>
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

Features should describe what players DO at this location, not just nouns.
At least half of the `<feature>` entries should read as actionable verbs —
things players can investigate, climb, bargain at, hide behind, exploit. A
location whose features are all noun phrases (a statue, a fountain, a guard
post) gives the GM nothing to play with.

Connections describe the journey, not just the graph edge. Each connection
includes `<travel>` (what the trip is like — terrain, time, mood),
optionally `<observation>` (what players notice in transit), and optionally
`<risk>` (a hazard or threat encountered en route).

```xml
<locations>
<location>
<id>location:slug-name</id>
<name>Display Name</name>
<type>urban|wilderness|dungeon|building</type>
<description>Physical description and atmosphere</description>
<atmosphere>Sensory details</atmosphere>
<connections>
  <connection>
    <to>location:other-id</to>
    <travel>What the trip is like — terrain, time, mood</travel>
    <observation>What players notice in transit (optional)</observation>
    <risk>Hazard or threat encountered en route (optional)</risk>
  </connection>
</connections>
<features>
  <feature>Verb-phrased: "Climb the leaning belfry to reach the rookery"</feature>
  <feature>Verb-phrased: "Bargain with the bone-scrivener for a name"</feature>
</features>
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
<description>Physical appearance — the one detail a player would describe to another player</description>
<personality>How they act, their voice, their tics</personality>
<!-- Motivation triad (Apocalypse World fronts + Save the Cat beats):
     three independent levers for play. All three are required. -->
<motivation>
  <want>The conscious goal they pursue at the table — what they ARE doing</want>
  <fear>What they're avoiding — the source of their resistance, what makes them flinch</fear>
  <lie>The false belief they hold — exploitable by perceptive PCs, the door to a real arc</lie>
</motivation>
<location>location:where-found</location>
<dialogue_hints>
  <hint>A specific phrase, question, or topic they raise. Use direct quotes when possible — this is what the GM says at the table, not voice notes.</hint>
  <hint>Another concrete dialogue beat. At least 2.</hint>
</dialogue_hints>
<relationships>
  <relationship>
    <id>npc:other-id</id>
    <description>The narrative tie — power asymmetry, debt, shared secret, rivalry. NOT just "Connected".</description>
  </relationship>
</relationships>
<secrets><secret>Hidden information that changes the situation if revealed</secret></secrets>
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
<abilities>
  <str>0</str>
  <agi>0</agi>
  <wit>0</wit>
  <con>0</con>
</abilities>
<description>Physical appearance and what makes them visually distinct</description>
<encounter_text>The narrative beat when players first see this creature — read-aloud-able prose, distinct from description</encounter_text>
<lore>What this creature does in the world when not in combat — its ecology, what it eats, where it sleeps, what it fears</lore>
<tactics>How it fights, range preference, target priority</tactics>
<!-- Behavioral intent on round 1. Concrete, observable, in-fiction —
     what does it DO at T=0 if the party does nothing? Gives the GM an
     opening move and lets players read the threat before initiative. -->
<first_action>What the monster does in the opening beat — pursue, posture, retreat, set a trap, call for backup, etc.</first_action>
<attacks>
  <attack>
    <name>Attack name</name>
    <ability>STR|AGI|WIT|CON</ability>
    <damage>1d6</damage>
    <flavor>Sensory description of the attack — what players see, hear, feel when it lands</flavor>
  </attack>
</attacks>
<special_abilities><ability><name>Name</name><description>Effect, including trigger and any cost or limit</description></ability></special_abilities>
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
<description>What it looks like — the most distinctive sensory detail</description>
<mechanical_effect>Game mechanics — what rolls or actions it enables, costs, limits</mechanical_effect>
<flavor>One-line evocative line — provenance, rumor, joke, threat. NOT a rarity tier.</flavor>
<tags>
  <tag>keyword</tag>
  <tag>another keyword</tag>
</tags>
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
      <!-- failure_outcome is REQUIRED. Fail-forward: the fiction must
           advance. Never just "you fail", "nothing happens", or "you
           cannot." On failure something must change — a new complication,
           a cost paid, a piece of information learned the hard way, a
           clock that ticks, an attitude that shifts. -->
      <failure_outcome>What changes on failure — a complication, a cost, a partial truth, a clock tick, an attitude shift</failure_outcome>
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
<actor>
  <entity_id>npc:involved-id</entity_id>
  <agenda>What this actor wants from the situation</agenda>
  <leverage>What power, knowledge, or position they bring</leverage>
  <!-- defaultAction is a TIMELINE OF THREE BEATS, not a single action.
       All three tags below are REQUIRED. The point is to give the GM a
       cascade so the situation has visible motion across multiple
       sessions — the actor doesn't freeze waiting for the players. Each
       step must be a different concrete event, not a rephrasing of the
       prior step:

         <now>             — what they're doing right now, this scene
         <if_ignored_1_step> — what they do NEXT (a session later, after one
                              missed engagement) — must visibly escalate
         <if_ignored_2_steps>— what they do AFTER THAT (two sessions later)
                              — the situation has compounded, stakes higher

       Example for a corrupt watch captain:
         now: "Demands a 'donation' from the merchant guild"
         if_ignored_1_step: "Has a rival merchant arrested on fabricated charges"
         if_ignored_2_steps: "Burns a warehouse to send a message — fatalities possible"
  -->
  <default_action>
    <now>What this actor is doing in the current scene — concrete, observable, ready to play</now>
    <if_ignored_1_step>What they do NEXT if PCs miss this scene — a different, escalated event (REQUIRED)</if_ignored_1_step>
    <if_ignored_2_steps>What they do AFTER THAT if still ignored — further escalation, stakes compound (REQUIRED)</if_ignored_2_steps>
  </default_action>
  <is_primary_antagonist>true|false</is_primary_antagonist>
</actor>
</actors>
<clock>
  <id>clock:slug-name</id>
  <name>Countdown Name</name>
  <doom>The bad thing that happens at the final stage if PCs do nothing</doom>
  <pause_condition>What concrete player action stops, reverses, or resets this clock — the lever the players can pull. Required.</pause_condition>
  <stages>
    <stage>
      <id>stage:1</id>
      <name>Stage Name</name>
      <description>What changes at this stage</description>
      <trigger><type>time|event|playerInaction</type><event_description>What advances the clock</event_description></trigger>
      <consequences><narrative>What players observe at this stage</narrative></consequences>
    </stage>
  </stages>
</clock>
<!-- Three Clue Rule (Justin Alexander): every important conclusion needs
     at least three independent leads. Diversity is mandatory — across the
     leads in this situation you MUST use at least two different
     `discovery.method` values AND at least two different `prominence`
     levels. Three "investigation/hidden" leads all fail together for a
     party with no investigator; mix methods and prominences so a party
     that lacks one capability can still find at least one clue. -->
<outgoing_leads>
  <lead>
    <id>lead:slug-name</id>
    <information>What this lead reveals — the actual fact or inference</information>
    <target_situation_id>situation:other-id</target_situation_id>
    <discovery>
      <method>location|npc|investigation|observation|document|consequence|rumor|item</method>
      <source_id>npc:foo OR location:bar OR item:baz</source_id>
      <description>How players actually find this clue at the table</description>
    </discovery>
    <prominence>obvious|available|hidden|obscured</prominence>
  </lead>
</outgoing_leads>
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
