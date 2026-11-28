/**
 * Table — native `<table>` markup with GlyphKit styling (#998).
 *
 * Six thin wrappers (`Table`, `TableHead`, `TableBody`, `TableRow`,
 * `TableHeaderCell`, `TableCell`), each rendering the matching native element,
 * forwarding its ref and passing every native attribute through. Semantics stay
 * the browser's: no roles are added and nothing is virtualised.
 *
 * Borders step down in weight: the table frame and the header rule use
 * `--border-medium` (`border-pixel`), row dividers use `--border-thin`. Header
 * text is the pixel font at `--typo-label`; body text is `--typo-body`. All
 * colours are theme tokens.
 *
 * `density` is set once on `Table` and read by every cell through context, so
 * a compact table needs no per-cell props.
 *
 * @example
 * <Table density="compact">
 *   <TableHead>
 *     <TableRow>
 *       <TableHeaderCell>Name</TableHeaderCell>
 *       <TableHeaderCell>HP</TableHeaderCell>
 *     </TableRow>
 *   </TableHead>
 *   <TableBody>
 *     <TableRow>
 *       <TableHeaderCell scope="row">Ghoul</TableHeaderCell>
 *       <TableCell numeric>12</TableCell>
 *     </TableRow>
 *   </TableBody>
 * </Table>
 */

"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export type TableDensity = "compact" | "default";

const TableDensityContext = React.createContext<TableDensity>("default");

/** Cell padding per density. Exported so tests and callers share one source. */
export const TABLE_CELL_PADDING: Record<TableDensity, string> = {
  default: "px-3 py-2",
  compact: "px-2 py-1",
};

const RULE_COLOR = "border-[color-mix(in_srgb,var(--foreground-muted)_40%,transparent)]";

export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Cell padding for every cell in the table. Default "default". */
  density?: TableDensity;
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(function Table(
  { density = "default", className, ...props },
  ref
) {
  return (
    <TableDensityContext.Provider value={density}>
      <table
        ref={ref}
        data-density={density}
        className={cn(
          "w-full border-collapse rounded-none border-pixel",
          RULE_COLOR,
          "bg-[var(--surface)] text-left text-[length:var(--typo-body,14px)] text-[var(--foreground)]",
          className
        )}
        {...props}
      />
    </TableDensityContext.Provider>
  );
});

export type TableHeadProps = React.HTMLAttributes<HTMLTableSectionElement>;

export const TableHead = React.forwardRef<HTMLTableSectionElement, TableHeadProps>(
  function TableHead({ className, ...props }, ref) {
    return (
      <thead
        ref={ref}
        className={cn(
          "border-b-[length:var(--border-medium,2px)] border-solid bg-[var(--surface-elevated)]",
          RULE_COLOR,
          className
        )}
        {...props}
      />
    );
  }
);

export type TableBodyProps = React.HTMLAttributes<HTMLTableSectionElement>;

export const TableBody = React.forwardRef<HTMLTableSectionElement, TableBodyProps>(
  function TableBody({ className, ...props }, ref) {
    return <tbody ref={ref} className={cn(className)} {...props} />;
  }
);

export type TableRowProps = React.HTMLAttributes<HTMLTableRowElement>;

export const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(function TableRow(
  { className, ...props },
  ref
) {
  return (
    <tr
      ref={ref}
      className={cn(
        "border-b-[length:var(--border-thin,1px)] border-solid last:border-b-0",
        RULE_COLOR,
        className
      )}
      {...props}
    />
  );
});

export interface TableHeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  /** Which cells this header labels. Default "col"; use "row" in a body row. */
  scope?: "col" | "row";
  /** Right-align with tabular figures, to sit over a numeric column. */
  numeric?: boolean;
}

export const TableHeaderCell = React.forwardRef<HTMLTableCellElement, TableHeaderCellProps>(
  function TableHeaderCell({ scope = "col", numeric = false, className, ...props }, ref) {
    const density = React.useContext(TableDensityContext);
    return (
      <th
        ref={ref}
        scope={scope}
        data-numeric={numeric || undefined}
        className={cn(
          TABLE_CELL_PADDING[density],
          "font-pixel text-[length:var(--typo-label,11px)] font-normal uppercase tracking-wider",
          scope === "row"
            ? "align-top text-[var(--foreground)]"
            : "align-bottom text-[var(--foreground-secondary)]",
          numeric ? "text-right tabular-nums" : "text-left",
          className
        )}
        {...props}
      />
    );
  }
);

export interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  /** Right-align with tabular figures so digits line up down the column. */
  numeric?: boolean;
}

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(function TableCell(
  { numeric = false, className, ...props },
  ref
) {
  const density = React.useContext(TableDensityContext);
  return (
    <td
      ref={ref}
      data-numeric={numeric || undefined}
      className={cn(
        TABLE_CELL_PADDING[density],
        "align-top text-[length:var(--typo-body,14px)] text-[var(--foreground-secondary)]",
        numeric ? "text-right tabular-nums" : "text-left",
        className
      )}
      {...props}
    />
  );
});
