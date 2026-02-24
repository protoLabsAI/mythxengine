import type { Meta, StoryObj } from "@storybook/react";
import { AISuggestionsPanel, AISuggestionInline } from "./AISuggestionsPanel";
import type { AISuggestion } from "./AISuggestionsPanel";

const meta: Meta<typeof AISuggestionsPanel> = {
  title: "Game/AISuggestionsPanel",
  component: AISuggestionsPanel,
  parameters: {
    layout: "centered",
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div style={{ width: 360 }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AISuggestionsPanel>;

const suggestions: AISuggestion[] = [
  {
    id: "s1",
    action: "Search the bookshelf for hidden compartments",
    reasoning: "The dust patterns suggest one section has been moved recently",
    confidence: 0.85,
    category: "exploration",
  },
  {
    id: "s2",
    action: "Ask the innkeeper about the missing merchant",
    reasoning: "Merchants pass through here regularly - the innkeeper would notice",
    confidence: 0.72,
    category: "dialogue",
  },
  {
    id: "s3",
    action: "Set up an ambush at the crossroads",
    reasoning: "The bandits use this route every evening",
    confidence: 0.6,
    category: "combat",
  },
];

export const WithSuggestions: Story = {
  args: {
    suggestions,
    onAccept: (id) => console.log("Accept:", id),
    onModify: (id, text) => console.log("Modify:", id, text),
    onIgnore: () => console.log("Ignore all"),
  },
};

export const SingleSuggestion: Story = {
  args: {
    suggestions: [suggestions[0]],
    onAccept: (id) => console.log("Accept:", id),
    onModify: (id, text) => console.log("Modify:", id, text),
    onIgnore: () => console.log("Ignore"),
  },
};

export const Loading: Story = {
  args: {
    suggestions: [],
    isLoading: true,
    onAccept: (id) => console.log("Accept:", id),
    onModify: (id, text) => console.log("Modify:", id, text),
    onIgnore: () => console.log("Ignore"),
  },
};

export const Inline: StoryObj<typeof AISuggestionInline> = {
  render: (args) => <AISuggestionInline {...args} />,
  args: {
    suggestion: suggestions[0],
    onAccept: () => console.log("Accepted"),
  },
};
