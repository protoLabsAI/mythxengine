// @vitest-environment jsdom
/**
 * Table (#998): each part renders its native element and forwards the ref,
 * TableHeaderCell sets `scope`, `numeric` right-aligns with tabular figures,
 * and `density` on Table changes every cell's padding.
 */

import { describe, it, expect, afterEach } from "vitest";
import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TABLE_CELL_PADDING,
  type TableDensity,
} from "../components/index.js";

afterEach(cleanup);

function Bestiary({ density }: { density?: TableDensity }) {
  return (
    <Table density={density} aria-label="Bestiary">
      <TableHead>
        <TableRow>
          <TableHeaderCell>Monster</TableHeaderCell>
          <TableHeaderCell numeric>HP</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        <TableRow>
          <TableHeaderCell scope="row">Ghoul</TableHeaderCell>
          <TableCell numeric>12</TableCell>
        </TableRow>
        <TableRow>
          <TableHeaderCell scope="row">Drowned</TableHeaderCell>
          <TableCell>Soaked</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

describe("Table elements and refs", () => {
  it("renders native table elements and forwards each ref", () => {
    const refs = {
      table: createRef<HTMLTableElement>(),
      head: createRef<HTMLTableSectionElement>(),
      body: createRef<HTMLTableSectionElement>(),
      row: createRef<HTMLTableRowElement>(),
      th: createRef<HTMLTableCellElement>(),
      td: createRef<HTMLTableCellElement>(),
    };
    render(
      <Table ref={refs.table} id="t" data-testid="t">
        <TableHead ref={refs.head}>
          <TableRow>
            <TableHeaderCell ref={refs.th}>Name</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody ref={refs.body}>
          <TableRow ref={refs.row}>
            <TableCell ref={refs.td} colSpan={2}>
              Ghoul
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    );
    expect(refs.table.current?.tagName).toBe("TABLE");
    expect(refs.table.current?.id).toBe("t");
    expect(refs.head.current?.tagName).toBe("THEAD");
    expect(refs.body.current?.tagName).toBe("TBODY");
    expect(refs.row.current?.tagName).toBe("TR");
    expect(refs.th.current?.tagName).toBe("TH");
    expect(refs.td.current?.tagName).toBe("TD");
    expect(refs.td.current?.colSpan).toBe(2);
    expect(screen.getByRole("table")).toBe(refs.table.current);
  });

  it("merges a caller className", () => {
    render(<Table className="my-table" />);
    expect(screen.getByRole("table").className).toContain("my-table");
  });
});

describe("TableHeaderCell scope", () => {
  it("defaults to col and accepts row", () => {
    render(<Bestiary />);
    expect(screen.getByRole("columnheader", { name: "Monster" }).getAttribute("scope")).toBe("col");
    expect(screen.getByRole("rowheader", { name: "Ghoul" }).getAttribute("scope")).toBe("row");
  });

  it("uses the pixel font at --typo-label", () => {
    render(<Bestiary />);
    const th = screen.getByRole("columnheader", { name: "Monster" });
    expect(th.className).toContain("font-pixel");
    expect(th.className).toContain("text-[length:var(--typo-label,11px)]");
  });
});

describe("numeric cells", () => {
  it("right-align with tabular figures", () => {
    render(<Bestiary />);
    const hp = screen.getByRole("cell", { name: "12" });
    expect(hp.className).toContain("text-right");
    expect(hp.className).toContain("tabular-nums");
    expect(hp.className).not.toContain("text-left");
    const header = screen.getByRole("columnheader", { name: "HP" });
    expect(header.className).toContain("text-right");
  });

  it("non-numeric cells stay left-aligned at --typo-body", () => {
    render(<Bestiary />);
    const cell = screen.getByRole("cell", { name: "Soaked" });
    expect(cell.className).toContain("text-left");
    expect(cell.className).not.toContain("tabular-nums");
    expect(cell.className).toContain("text-[length:var(--typo-body,14px)]");
  });
});

describe("density", () => {
  it("compact and default use different padding", () => {
    expect(TABLE_CELL_PADDING.compact).not.toBe(TABLE_CELL_PADDING.default);
  });

  it.each<TableDensity>(["default", "compact"])("%s padding reaches every cell", (density) => {
    render(<Bestiary density={density} />);
    const other = density === "compact" ? "default" : "compact";
    expect(screen.getByRole("table").dataset.density).toBe(density);
    const cells = [
      ...screen.getAllByRole("columnheader"),
      ...screen.getAllByRole("rowheader"),
      ...screen.getAllByRole("cell"),
    ];
    expect(cells).toHaveLength(6);
    for (const cell of cells) {
      for (const cls of TABLE_CELL_PADDING[density].split(" "))
        expect(cell.classList).toContain(cls);
      for (const cls of TABLE_CELL_PADDING[other].split(" "))
        expect(cell.classList).not.toContain(cls);
    }
  });

  it("defaults to default density", () => {
    render(<Bestiary />);
    expect(screen.getByRole("table").dataset.density).toBe("default");
    expect(screen.getByRole("cell", { name: "12" }).classList).toContain("py-2");
  });
});

describe("theme tokens only", () => {
  it("no hex colours or Tailwind palette classes", () => {
    render(<Bestiary />);
    const all = [screen.getByRole("table"), ...screen.getByRole("table").querySelectorAll("*")];
    for (const el of all) {
      const cls = el.getAttribute("class") ?? "";
      expect(cls).not.toMatch(/#[0-9a-f]{3,8}/i);
      expect(cls).not.toMatch(
        /\b(?:text|bg|border)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/
      );
    }
  });
});
