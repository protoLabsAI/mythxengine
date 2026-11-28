import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Field, Input, Select, Textarea } from "@mythxengine/glyphkit";

const meta: Meta<typeof Field> = {
  title: "3 Primitives/Field",
  component: Field,
  parameters: { layout: "centered" },
};
export default meta;
type Story = StoryObj<typeof Field>;

const column: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 20,
  width: 320,
};

export const WithInput: Story = {
  render: () => (
    <div style={column}>
      <Field label="Character name" hint="Up to 20 letters.">
        <Input placeholder="Jack Rourke" />
      </Field>
    </div>
  ),
};

export const WithTextarea: Story = {
  render: () => (
    <div style={column}>
      <Field label="Backstory" hint="A sentence or two the GM can hook into.">
        <Textarea placeholder="Raised on the Blackwater docks…" />
      </Field>
    </div>
  ),
};

export const WithSelect: Story = {
  render: () => (
    <div style={column}>
      <Field label="Archetype" required>
        <Select defaultValue="rogue">
          <option value="fighter">Fighter</option>
          <option value="rogue">Rogue</option>
          <option value="wizard">Wizard</option>
        </Select>
      </Field>
    </div>
  ),
};

export const States: Story = {
  render: () => (
    <div style={column}>
      <Field label="Hint" hint="Shown under the control, linked by aria-describedby.">
        <Input placeholder="With a hint" />
      </Field>
      <Field label="Required" required>
        <Input placeholder="Required field" />
      </Field>
      <Field label="Error" error="That name is already taken.">
        <Input defaultValue="Rook" />
      </Field>
      <Field
        label="Hint and error"
        required
        hint="Pick the class you'll play."
        error="Choose an archetype to continue."
      >
        <Select defaultValue="">
          <option value="">—</option>
          <option value="fighter">Fighter</option>
        </Select>
      </Field>
      <Field label="Textarea error" error="Backstory can't be empty.">
        <Textarea />
      </Field>
    </div>
  ),
};
