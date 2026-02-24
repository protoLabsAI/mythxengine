import type { Meta, StoryObj } from "@storybook/react";
import { RestResultCard } from "@/components/game-events/RestResultCard";
import type { CharacterRestDisplay } from "@/components/game-events/RestResultCard";

const meta: Meta<typeof RestResultCard> = {
  title: "4 Game/Events/RestResultCard",
  component: RestResultCard,
  parameters: { layout: "centered" },
};

export default meta;
type Story = StoryObj<typeof RestResultCard>;

const partyResults: CharacterRestDisplay[] = [
  {
    characterName: "Elara the Swift",
    hpRecovered: 20,
    hpBefore: 45,
    hpAfter: 65,
    hpMax: 80,
    stressRecovered: 1,
    stressBefore: 4,
    stressAfter: 3,
    conditionsCleared: [],
  },
  {
    characterName: "Theron the Bold",
    hpRecovered: 25,
    hpBefore: 30,
    hpAfter: 55,
    hpMax: 100,
    stressRecovered: 1,
    stressBefore: 6,
    stressAfter: 5,
    conditionsCleared: [],
  },
];

export const ShortRest: Story = {
  args: {
    restType: "short",
    durationHours: 1,
    results: partyResults,
    timeAdvanced: 60,
    message: "The party catches their breath in a sheltered alcove.",
  },
};

export const LongRest: Story = {
  args: {
    restType: "long",
    durationHours: 8,
    results: [
      {
        characterName: "Elara the Swift",
        hpRecovered: 40,
        hpBefore: 40,
        hpAfter: 80,
        hpMax: 80,
        stressRecovered: 2,
        stressBefore: 5,
        stressAfter: 3,
        conditionsCleared: ["Exhausted"],
      },
      {
        characterName: "Theron the Bold",
        hpRecovered: 50,
        hpBefore: 50,
        hpAfter: 100,
        hpMax: 100,
        stressRecovered: 2,
        stressBefore: 3,
        stressAfter: 1,
        conditionsCleared: ["Shaken", "Winded"],
      },
    ],
    timeAdvanced: 480,
    message: "You settle in for the night. The fire crackles as the stars wheel overhead.",
  },
};

export const CampRest: Story = {
  args: {
    restType: "camp",
    durationHours: 12,
    results: [
      {
        characterName: "Elara the Swift",
        hpRecovered: 80,
        hpBefore: 0,
        hpAfter: 80,
        hpMax: 80,
        stressRecovered: 7,
        stressBefore: 7,
        stressAfter: 0,
        conditionsCleared: ["Poisoned", "Exhausted", "Frightened"],
      },
    ],
    timeAdvanced: 720,
    message: "A full day of rest at the riverside camp restores body and spirit.",
  },
};

export const NoRecoveryNeeded: Story = {
  args: {
    restType: "short",
    durationHours: 1,
    results: [
      {
        characterName: "Grimrok the Wise",
        hpRecovered: 0,
        hpBefore: 100,
        hpAfter: 100,
        hpMax: 100,
        stressRecovered: 0,
        stressBefore: 0,
        stressAfter: 0,
        conditionsCleared: [],
      },
    ],
    timeAdvanced: 60,
    message: "A brief pause. Not much to recover from.",
  },
};

export const Loading: Story = {
  args: {
    restType: "long",
    durationHours: 8,
    results: [],
    timeAdvanced: 0,
    status: "executing",
  },
};
