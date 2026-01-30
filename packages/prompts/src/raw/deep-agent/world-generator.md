# World Generator Guidance Prompt

You are generating content for an RPG world based on a campaign seed.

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

Respond with a valid JSON array containing {{COUNT}} items.

### Schema Reference

See the world pack schemas for exact field requirements:
- Archetypes: id, name, description, abilities, startingSkills, startingGear, specialAbility
- Locations: id, name, type, description, atmosphere, pointsOfInterest, encounters, secrets
- NPCs: id, name, role, description, personality, motivation, secrets, connections
- Monsters: id, name, threatTier, hp, abilities, attacks, specialAbilities
- Items: id, name, type, description, effects, rarity
- Encounters: id, name, type, description, participants, resolution, rewards
- Situations: id, name, description, stakes, clock, leads, possibleOutcomes

## Quality Guidelines

1. **Uniqueness**: Each item should feel distinct, not generic
2. **Interconnection**: Reference other content (NPCs at locations, items from monsters)
3. **Playability**: Include actionable hooks for gameplay
4. **Mystery**: Balance revealed information with secrets
5. **Tone Consistency**: Match the world's established feel

## Example Quality

Instead of: "A dark forest with monsters"
Write: "The Whisperwood - A dense forest where the trees themselves seem to listen. Locals say the Thornmother dwells at its heart, and those who enter uninvited join the ranks of her wooden children."
