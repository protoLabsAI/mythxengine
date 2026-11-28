import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { expect, within } from "storybook/test";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type TableDensity,
} from "@mythxengine/glyphkit";

const MONSTERS = [
  { name: "Ghoul", tier: "Minion", hp: 7, armor: 1 },
  { name: "Drowned Sailor", tier: "Standard", hp: 14, armor: 2 },
  { name: "Harbor Wyrm", tier: "Boss", hp: 112, armor: 4 },
];

function Bestiary({ density, numeric }: { density?: TableDensity; numeric?: boolean }) {
  return (
    <Table density={density} aria-label="Bestiary">
      <TableHead>
        <TableRow>
          <TableHeaderCell>Monster</TableHeaderCell>
          <TableHeaderCell>Tier</TableHeaderCell>
          <TableHeaderCell numeric={numeric}>HP</TableHeaderCell>
          <TableHeaderCell numeric={numeric}>Armor</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {MONSTERS.map((m) => (
          <TableRow key={m.name}>
            <TableCell>{m.name}</TableCell>
            <TableCell>{m.tier}</TableCell>
            <TableCell numeric={numeric}>{m.hp}</TableCell>
            <TableCell numeric={numeric}>{m.armor}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const meta: Meta<typeof Table> = {
  title: "3 Primitives/Table",
  component: Table,
  parameters: { layout: "centered" },
  decorators: [
    (Story) => (
      <div style={{ width: 480 }}>
        <Story />
      </div>
    ),
  ],
};
export default meta;
type Story = StoryObj<typeof Table>;

export const Default: Story = {
  render: () => <Bestiary />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("table", { name: "Bestiary" })).toBeVisible();
    await expect(canvas.getByRole("columnheader", { name: "Monster" })).toHaveAttribute(
      "scope",
      "col"
    );
  },
};

export const Compact: Story = {
  render: () => <Bestiary density="compact" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("table")).toHaveAttribute("data-density", "compact");
  },
};

export const NumericColumn: Story = {
  name: "Numeric column",
  render: () => <Bestiary numeric />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("cell", { name: "112" })).toHaveStyle({ textAlign: "right" });
  },
};

export const RowHeaders: Story = {
  name: "Row headers",
  render: () => (
    <Table aria-label="Stat block">
      <TableBody>
        <TableRow>
          <TableHeaderCell scope="row">Hit points</TableHeaderCell>
          <TableCell numeric>14</TableCell>
        </TableRow>
        <TableRow>
          <TableHeaderCell scope="row">Armor</TableHeaderCell>
          <TableCell numeric>2</TableCell>
        </TableRow>
        <TableRow>
          <TableHeaderCell scope="row">Weakness</TableHeaderCell>
          <TableCell>Fire, salt</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("rowheader", { name: "Armor" })).toHaveAttribute("scope", "row");
  },
};
