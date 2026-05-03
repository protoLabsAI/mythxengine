import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SourcebookPage } from "@/components/world-browser/SourcebookPage";
import { EntityImageEditProvider } from "@/components/world-browser/EntityImageEditContext";

/**
 * SourcebookPage — D&D-style sourcebook page container for entity
 * renderers. Provides a parchment-tinted background with a gold pixel
 * border frame, optional two-column text layout, and four named
 * sub-components for common patterns (DropCap, StatBlock, GmOnly,
 * ImageSlot).
 *
 * The 11 entity page renderers (ArchetypePage, NPCPage, LocationPage,
 * etc.) all compose around this container. Stories below cover the
 * frame variants, sub-component patterns, and the click-to-edit
 * ImageSlot affordance shipped in #299.
 */
const meta: Meta<typeof SourcebookPage> = {
  title: "9 Features/WorldEditor/SourcebookPage",
  component: SourcebookPage,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Parchment-style page frame with sub-components for entity renderers. Tinted background, ornate gold border, 4-column gap when twoColumn is on.",
      },
    },
  },
  argTypes: {
    twoColumn: { control: "boolean" },
  },
};

export default meta;
type Story = StoryObj<typeof SourcebookPage>;

const SAMPLE_PORTRAIT = "/api/media/world/sample-world/npc_captain-ravens_portrait_111.png";

// ─── Stories ──────────────────────────────────────────────────────

/**
 * Empty single-column page — just the frame, no sub-components.
 * Used as the visual baseline for the parchment styling.
 */
export const Empty: Story = {
  args: {
    children: <p className="text-(--foreground)">Empty page — drop entity content in here.</p>,
  },
};

/**
 * DropCap — opening paragraph with a decorative enlarged first letter.
 * Used by NPCs / archetypes / monsters for the lead description.
 */
export const WithDropCap: Story = {
  args: {
    children: (
      <SourcebookPage.DropCap>
        Once a feared bounty hunter of the Twilight Compact, Mara now seeks redemption in the ruined
        cities of the south. Her crossbow has accounted for many lords, kings, and at least one
        godling.
      </SourcebookPage.DropCap>
    ),
  },
};

/**
 * StatBlock — bordered key-value table for stats / traits / scores.
 * Title is optional; entries render as a two-column grid inside.
 */
export const WithStatBlock: Story = {
  args: {
    children: (
      <SourcebookPage.StatBlock
        title="Combat Stats"
        entries={[
          { label: "HP", value: 42 },
          { label: "AC", value: 15 },
          { label: "Speed", value: "30 ft" },
          { label: "Str", value: 14 },
          { label: "Dex", value: 18 },
          { label: "Con", value: 12 },
        ]}
      />
    ),
  },
};

/**
 * GmOnly — hidden-by-default disclosure section for spoiler/secret
 * content. The label customises the section header (defaults to
 * "GM Only").
 */
export const WithGmOnly: Story = {
  args: {
    children: (
      <>
        <p>
          Captain Ravens cuts a striking figure on the deck of the Wraith — gold-lined coat, peg
          leg, and a parrot that whispers cryptic prophecies.
        </p>
        <SourcebookPage.GmOnly>
          Ravens is secretly working for the Thieves' Guild. The parrot is bound to a minor devil
          that feeds her information in exchange for occasional sacrifices.
        </SourcebookPage.GmOnly>
      </>
    ),
  },
};

/**
 * ImageSlot static — without an EntityImageEditProvider, the slot
 * renders as a plain figure. No role="button", no hover overlay,
 * no cursor change. This is how it appears in storybook / session play.
 */
export const ImageSlotStatic: Story = {
  args: {
    children: (
      <>
        <SourcebookPage.ImageSlot
          src={SAMPLE_PORTRAIT}
          alt="Captain Ravens"
          position="right"
          caption="Captain Ravens, Bounty Hunter"
        />
        <SourcebookPage.DropCap>
          A weathered captain with a peg leg and a parrot bound to a minor devil. Speaks in
          half-quoted scripture and never breaks eye contact.
        </SourcebookPage.DropCap>
      </>
    ),
  },
};

/**
 * ImageSlot editable — wrapped in EntityImageEditProvider, the slot
 * becomes click-to-edit: role="button", hover overlay reads "Edit",
 * cursor changes, keyboard activates via Enter/Space. The placeholder
 * also swaps "No Image" → "Click to add" hint.
 *
 * Click the slot to fire the openEditModal callback (logs to console
 * here — in the editor it opens the EntityImageEditModal).
 */
export const ImageSlotEditable: Story = {
  decorators: [
    (Story) => (
      <EntityImageEditProvider
        openEditModal={() => {
          console.log("openEditModal fired");
        }}
      >
        <Story />
      </EntityImageEditProvider>
    ),
  ],
  args: {
    children: (
      <>
        <SourcebookPage.ImageSlot
          src={SAMPLE_PORTRAIT}
          alt="Captain Ravens"
          position="right"
          caption="Captain Ravens (click to edit)"
        />
        <SourcebookPage.DropCap>
          Hover the portrait — overlay reveals the Edit affordance. Click or focus + Enter fires the
          openEditModal callback (logs to the console).
        </SourcebookPage.DropCap>
      </>
    ),
  },
};

/**
 * ImageSlot placeholder editable — no src + provider mounted. Shows the
 * "Click to add" hint instead of "No Image" so the affordance is
 * discoverable even when the entity has no image yet.
 */
export const ImageSlotPlaceholderEditable: Story = {
  decorators: [
    (Story) => (
      <EntityImageEditProvider openEditModal={() => console.log("openEditModal fired")}>
        <Story />
      </EntityImageEditProvider>
    ),
  ],
  args: {
    children: (
      <>
        <SourcebookPage.ImageSlot position="center" alt="No portrait yet" />
        <p className="text-center text-(--foreground-muted)">
          Placeholder shows "Click to add" when editable; "No Image" when not.
        </p>
      </>
    ),
  },
};

/**
 * Two-column layout with all sub-components. Mirrors the typical
 * NPC / Archetype page composition: portrait on the right, drop-cap
 * lead, stat block, GM-only secret.
 */
export const FullPageNPC: Story = {
  args: {
    twoColumn: true,
    children: (
      <>
        <SourcebookPage.ImageSlot
          src={SAMPLE_PORTRAIT}
          alt="Captain Ravens"
          position="right"
          caption="Captain Ravens, Bounty Hunter"
        />
        <SourcebookPage.DropCap>
          Once a feared bounty hunter of the Twilight Compact, Mara Ravens now sails the Wraith from
          port to port, taking work where the gold is good and the questions are few. Her crossbow
          has accounted for many lords, kings, and at least one godling.
        </SourcebookPage.DropCap>
        <p className="mt-3">
          She speaks in half-quoted scripture and never breaks eye contact. The parrot on her
          shoulder whispers cryptic prophecies in a voice only she can hear.
        </p>
        <SourcebookPage.StatBlock
          title="Combat Stats"
          entries={[
            { label: "HP", value: 42 },
            { label: "AC", value: 15 },
            { label: "Speed", value: "30 ft" },
            { label: "Crossbow", value: "+7 / 1d10+4" },
          ]}
        />
        <SourcebookPage.GmOnly label="GM Secret">
          Ravens is secretly working for the Thieves' Guild. The parrot is bound to a minor devil
          that feeds her information in exchange for occasional sacrifices. If the party threatens
          to expose her, she'll offer them a partnership — or kill them.
        </SourcebookPage.GmOnly>
      </>
    ),
  },
};

/**
 * ImageSlot positions — same image rendered in all four position
 * variants so the floats / centering / full-width behaviors are
 * comparable side-by-side.
 */
export const ImageSlotPositions: Story = {
  args: {
    children: (
      <div className="space-y-6">
        <div>
          <h3 className="font-pixel text-(--accent) mb-2">position="left"</h3>
          <SourcebookPage.ImageSlot
            src={SAMPLE_PORTRAIT}
            alt="left"
            position="left"
            caption="Floats left"
          />
          <p>
            The slot floats left and the surrounding text wraps around it. Good for secondary
            illustrations that don't need the page's full attention.
          </p>
        </div>
        <div className="clear-both">
          <h3 className="font-pixel text-(--accent) mb-2">position="right"</h3>
          <SourcebookPage.ImageSlot
            src={SAMPLE_PORTRAIT}
            alt="right"
            position="right"
            caption="Floats right"
          />
          <p>
            The default for NPC / archetype portraits — wraps the lead paragraph around the portrait
            on the right.
          </p>
        </div>
        <div className="clear-both">
          <h3 className="font-pixel text-(--accent) mb-2">position="center"</h3>
          <SourcebookPage.ImageSlot
            src={SAMPLE_PORTRAIT}
            alt="center"
            position="center"
            caption="Centered"
          />
        </div>
        <div>
          <h3 className="font-pixel text-(--accent) mb-2">position="full"</h3>
          <SourcebookPage.ImageSlot
            src={SAMPLE_PORTRAIT}
            alt="full"
            position="full"
            caption="Full width (16:9 instead of 3:4)"
          />
        </div>
      </div>
    ),
  },
};
