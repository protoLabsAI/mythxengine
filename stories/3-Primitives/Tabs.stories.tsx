import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { PixelTabs, PixelTabPanel } from "@mythxengine/glyphkit";

const meta: Meta<typeof PixelTabs> = {
  title: "3 Primitives/Tabs",
  component: PixelTabs,
  parameters: { layout: "padded" },
};
export default meta;
type Story = StoryObj<typeof PixelTabs>;

const tabs = [
  { id: "display", label: "Display", icon: "🎨" },
  { id: "audio", label: "Audio", icon: "🔊" },
  { id: "session", label: "Session", icon: "🎲" },
  { id: "about", label: "About", icon: "ℹ️" },
];

export const Horizontal: Story = {
  render: () => {
    const [active, setActive] = React.useState("display");
    return (
      <div style={{ width: 480 }}>
        <PixelTabs tabs={tabs} activeTab={active} onTabChange={setActive} pixelFont />
        <PixelTabPanel id="display" activeTab={active} className="p-4">
          <p>Display settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="audio" activeTab={active} className="p-4">
          <p>Audio settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="session" activeTab={active} className="p-4">
          <p>Session settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="about" activeTab={active} className="p-4">
          <p>About this app…</p>
        </PixelTabPanel>
      </div>
    );
  },
};

export const Vertical: Story = {
  render: () => {
    const [active, setActive] = React.useState("display");
    return (
      <div style={{ display: "flex", width: 480, minHeight: 240 }}>
        <PixelTabs
          tabs={tabs}
          activeTab={active}
          onTabChange={setActive}
          orientation="vertical"
          pixelFont
        />
        <PixelTabPanel id="display" activeTab={active} className="p-4 flex-1">
          <p>Display settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="audio" activeTab={active} className="p-4 flex-1">
          <p>Audio settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="session" activeTab={active} className="p-4 flex-1">
          <p>Session settings…</p>
        </PixelTabPanel>
        <PixelTabPanel id="about" activeTab={active} className="p-4 flex-1">
          <p>About…</p>
        </PixelTabPanel>
      </div>
    );
  },
};
