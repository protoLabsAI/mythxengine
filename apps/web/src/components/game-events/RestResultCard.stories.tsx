import type { Meta, StoryObj } from "@storybook/react";
import { RestResultCard } from "./RestResultCard";

const meta: Meta<typeof RestResultCard> = {
  title: "Game Events/RestResultCard",
  component: RestResultCard,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 420 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof RestResultCard>;

export const ShortRest: Story = {
  args: {
    restType: "short",
    durationHours: 1,
    results: [
      {
        characterName: "Thorne Ashwood",
        hpBefore: 18,
        hpAfter: 25,
        maxHp: 30,
        stressBefore: 4,
        stressAfter: 3,
      },
    ],
    timeAdvanced: "1 hour",
    message: "The party takes a quick breather in the corridor.",
    status: "complete",
  },
};

export const LongRest: Story = {
  args: {
    restType: "long",
    durationHours: 8,
    results: [
      {
        characterName: "Thorne Ashwood",
        hpBefore: 12,
        hpAfter: 27,
        maxHp: 30,
        stressBefore: 5,
        stressAfter: 3,
        conditionsCleared: ["exhausted"],
      },
      {
        characterName: "Lyra Moonwhisper",
        hpBefore: 8,
        hpAfter: 22,
        maxHp: 22,
        stressBefore: 3,
        stressAfter: 1,
      },
    ],
    timeAdvanced: "8 hours",
    message: "The party sleeps through the night at the inn.",
    status: "complete",
  },
};

export const CampRest: Story = {
  args: {
    restType: "camp",
    durationHours: 12,
    results: [
      {
        characterName: "Thorne Ashwood",
        hpBefore: 7,
        hpAfter: 30,
        maxHp: 30,
        stressBefore: 7,
        stressAfter: 0,
        conditionsCleared: ["poisoned", "exhausted", "frightened"],
      },
      {
        characterName: "Lyra Moonwhisper",
        hpBefore: 4,
        hpAfter: 22,
        maxHp: 22,
        stressBefore: 6,
        stressAfter: 0,
        conditionsCleared: ["weakened"],
      },
      {
        characterName: "Grimjaw",
        hpBefore: 20,
        hpAfter: 40,
        maxHp: 40,
        stressBefore: 2,
        stressAfter: 0,
      },
    ],
    timeAdvanced: "12 hours",
    message: "The party makes camp in a sheltered grove and recovers fully.",
    status: "complete",
  },
};

export const SingleCharacter: Story = {
  args: {
    restType: "short",
    durationHours: 1,
    results: [
      {
        characterName: "Sera Brightblade",
        hpBefore: 20,
        hpAfter: 25,
        maxHp: 25,
        stressBefore: 2,
        stressAfter: 1,
      },
    ],
    timeAdvanced: "1 hour",
    status: "complete",
  },
};

export const Loading: Story = {
  args: {
    restType: "long",
    durationHours: 8,
    results: [],
    timeAdvanced: "",
    status: "executing",
  },
};
