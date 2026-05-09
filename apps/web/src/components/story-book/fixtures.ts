/**
 * Mock fixtures for the story-book Storybook scaffold.
 *
 * Hand-authored sample pages in the same shape we expect to consume
 * from the act/page server data once integration starts. Keep these
 * representative — drop caps, scene images, embedded portraits,
 * dialogue, mechanical outcomes — so we can dial in the visual
 * language against realistic content.
 */

export interface SamplePage {
  pageNumber: number;
  sceneTitle: string;
  locationName: string;
  heroImageUrl?: string;
  heroCaption?: string;
  /**
   * Body content as a small recipe list. The story renders these as
   * prose / portraits / cards in the Storybook story file.
   */
  body: SamplePageBlock[];
}

export type SamplePageBlock =
  | { kind: "dropcap"; text: string }
  | { kind: "para"; text: string }
  | { kind: "portrait"; src?: string; alt: string; caption?: string; position?: "left" | "right" }
  | { kind: "dialogue"; speaker: string; text: string }
  | { kind: "outcome"; text: string };

export const SAMPLE_PAGES: SamplePage[] = [
  {
    pageNumber: 1,
    sceneTitle: "The Rusty Cog Tavern",
    locationName: "Frontier Town · Dusk",
    heroImageUrl:
      "/api/media/world/6428c75d-3f14-4d54-9091-f2ff45b96792/scene_bb8b2ef7_213415638.png",
    heroCaption:
      "Dusk settles over the embankment, lanterns flickering against the howl of the wind.",
    body: [
      {
        kind: "dropcap",
        text: "The door groans on rusted hinges, admitting you into a haze of woodsmoke and stale ale. Lantern light fights a losing battle against the early dark, catching on water stains and the scarred knuckles of a dozen locals who don't look up as you pass.",
      },
      {
        kind: "para",
        text: "The barkeep — a one-armed woman with a grease-stained apron — nods toward the back corner without a word. You slide into the booth, the wood sticky beneath your forearms. A dented tin cup and a mug of something that smells like burnt roots appear moments later.",
      },
      {
        kind: "para",
        text: "The tavern's quiet, but not empty.",
      },
    ],
  },
  {
    pageNumber: 2,
    sceneTitle: "A Stranger from the North",
    locationName: "The Rusty Cog Tavern",
    body: [
      {
        kind: "para",
        text: "Your eyes move past the regulars — a pair of miners arguing over a card game, an old woman nursing her cup in silence — and settle on the far wall.",
      },
      {
        kind: "portrait",
        src: undefined,
        alt: "The Northern Stranger",
        caption: "The Northern Stranger",
        position: "right",
      },
      {
        kind: "para",
        text: "A woman sits alone at a small table, her coat still dusted with the grey ash that marks the northern passes. Her gear is worn but practical: a patched satchel, a short blade at her hip, and a pair of goggles pushed up into her dark hair. She's watching the door, not the room — the posture of someone who's been followed, or at least expects to be.",
      },
      {
        kind: "outcome",
        text: "Perception (controlled) — Success. The barkeep slides a fresh rag across the counter, eyes flicking toward the woman for half a second before looking away.",
      },
    ],
  },
  {
    pageNumber: 3,
    sceneTitle: "The Lock at the Tracks",
    locationName: "Old Railway Tracks · Night",
    heroCaption: "Wind whips dust into your eyes; rusted rails cut through the earth like ribs.",
    body: [
      {
        kind: "para",
        text: "The scavenger leads you through the town's underbelly, down a slope of loose shale and twisted rebar, to where the old railway tracks cut through the earth like rusted ribs. The wind is worse here — a physical force that whips dust into your eyes and howls through the hollow cars of a derailed freight train.",
      },
      {
        kind: "para",
        text: "The stash house is a reinforced container wedged between two collapsed support pillars. It's sealed tight, the metal scarred by acid rain and time.",
      },
      {
        kind: "dialogue",
        speaker: "Scavenger",
        text: "This one's stubborn. Needs a hard reset or a really good pick. I can try the pick, but if the tumblers are fused... we might need force.",
      },
    ],
  },
  {
    pageNumber: 4,
    sceneTitle: "Defeat at the Roadside",
    locationName: "Road to the Bazaar · Late Night",
    body: [
      {
        kind: "para",
        text: "The warrior steps over the scout's broken body, raising its notched axe high. With a wet, guttural shout, it brings the blade down. The edge catches your collar and drags you flat, the world tilting.",
      },
      {
        kind: "outcome",
        text: "Damage taken — 6 HP. Tester is broken.",
      },
      {
        kind: "para",
        text: "You lie motionless in the dirt, your body completely spent. The pain has dulled to a heavy numbness, and your arms won't obey you.",
      },
    ],
  },
];
