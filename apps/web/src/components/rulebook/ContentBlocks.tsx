"use client";

import {
  Icon,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@mythxengine/glyphkit";
import type { ContentBlock } from "@mythxengine/rulebook";
import { InlineMarkdown } from "./InlineMarkdown";

/**
 * ContentBlock renderers — one per kind from the schema's discriminated
 * union. The dispatch component below switches on `kind` so callers
 * can render an entry's body with a single map.
 */

interface BlockProps {
  block: ContentBlock;
  entryHrefs: Map<string, string>;
}

export function ContentBlockView({ block, entryHrefs }: BlockProps) {
  switch (block.kind) {
    case "prose":
      return <ProseView block={block} entryHrefs={entryHrefs} />;
    case "table":
      return <TableView block={block} entryHrefs={entryHrefs} />;
    case "formula":
      return <FormulaView block={block} />;
    case "flowchart":
      return <FlowchartView block={block} />;
    case "callout":
      return <CalloutView block={block} entryHrefs={entryHrefs} />;
  }
}

function ProseView({
  block,
  entryHrefs,
}: {
  block: Extract<ContentBlock, { kind: "prose" }>;
  entryHrefs: Map<string, string>;
}) {
  return (
    <p className="font-pixel text-[length:var(--typo-body)] leading-relaxed text-(--foreground)/90">
      <InlineMarkdown text={block.text} entryHrefs={entryHrefs} />
    </p>
  );
}

function TableView({
  block,
  entryHrefs,
}: {
  block: Extract<ContentBlock, { kind: "table" }>;
  entryHrefs: Map<string, string>;
}) {
  return (
    <figure className="my-2">
      {block.caption && (
        <figcaption className="mb-2 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
          {block.caption}
        </figcaption>
      )}
      <div className="overflow-x-auto">
        <Table className="font-pixel">
          <TableHead>
            <TableRow>
              {block.headers.map((header, i) => (
                <TableHeaderCell key={i}>
                  <InlineMarkdown text={header} entryHrefs={entryHrefs} />
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {block.rows.map((row, ri) => (
              <TableRow key={ri}>
                {/* Rulebook tables are generic — the first column doesn't
                    always name the row (e.g. "Slot | Slot") and often holds
                    code identifiers a row header's uppercase would distort —
                    so every body cell stays a data cell. */}
                {row.map((cell, ci) => (
                  <TableCell key={ci}>
                    <InlineMarkdown text={cell} entryHrefs={entryHrefs} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </figure>
  );
}

function FormulaView({ block }: { block: Extract<ContentBlock, { kind: "formula" }> }) {
  return (
    <figure className="my-2 border-l-4 border-(--accent) bg-(--surface)/40 p-3">
      <div className="mb-1 font-pixel text-[length:var(--typo-caption)] uppercase tracking-wider text-(--foreground-muted)">
        {block.name}
      </div>
      <code className="block font-mono text-[length:var(--typo-body)] text-(--foreground)">
        {block.expression}
      </code>
      {block.variables && Object.keys(block.variables).length > 0 && (
        <dl className="mt-2 space-y-0.5 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
          {Object.entries(block.variables).map(([name, desc]) => (
            <div key={name} className="flex gap-2">
              <dt className="text-(--accent)">{name}</dt>
              <dd>= {desc}</dd>
            </div>
          ))}
        </dl>
      )}
    </figure>
  );
}

function FlowchartView({ block }: { block: Extract<ContentBlock, { kind: "flowchart" }> }) {
  // Render as a vertical step list. A future pass can swap in Mermaid
  // when we have it; the schema is ready for either treatment.
  return (
    <figure className="my-2">
      {block.caption && (
        <figcaption className="mb-2 font-pixel text-[length:var(--typo-caption)] text-(--foreground-muted)">
          {block.caption}
        </figcaption>
      )}
      <ol className="space-y-2 border-l-2 border-(--accent)/40 pl-4">
        {block.steps.map((step) => (
          <li
            key={step.id}
            className="font-pixel text-[length:var(--typo-body)] text-(--foreground)/90"
          >
            <span className="text-(--accent)">▸</span> {step.label}
            {step.next && step.next.length > 0 && (
              <span className="ml-2 text-(--foreground-muted) text-[length:var(--typo-caption)]">
                {step.next
                  .map((n) => {
                    const branchLabel = step.branchLabels?.[n];
                    return branchLabel ? `${branchLabel} → ${n}` : `→ ${n}`;
                  })
                  .join(" · ")}
              </span>
            )}
          </li>
        ))}
      </ol>
    </figure>
  );
}

const calloutToneStyles: Record<
  Extract<ContentBlock, { kind: "callout" }>["tone"],
  { border: string; iconBg: string; icon: string }
> = {
  info: {
    border: "border-(--accent)/60",
    iconBg: "bg-(--accent)/15 text-(--accent)",
    icon: "ui-info",
  },
  tip: {
    border: "border-(--primary)/60",
    iconBg: "bg-(--primary)/15 text-(--primary)",
    icon: "ui-zap",
  },
  warning: {
    border: "border-(--warning)/60",
    iconBg: "bg-(--warning)/15 text-(--warning)",
    icon: "ui-warning",
  },
  danger: {
    border: "border-(--error)/60",
    iconBg: "bg-(--error)/15 text-(--error)",
    icon: "ui-warning",
  },
  example: {
    border: "border-(--foreground-muted)/40",
    iconBg: "bg-(--foreground-muted)/15 text-(--foreground-muted)",
    icon: "ui-clipboard",
  },
};

function CalloutView({
  block,
  entryHrefs,
}: {
  block: Extract<ContentBlock, { kind: "callout" }>;
  entryHrefs: Map<string, string>;
}) {
  const styles = calloutToneStyles[block.tone];
  return (
    <aside
      className={`my-2 flex gap-3 border-l-4 ${styles.border} bg-(--surface)/40 p-3`}
      role={block.tone === "warning" || block.tone === "danger" ? "alert" : "note"}
    >
      <div className={`flex-shrink-0 p-1.5 ${styles.iconBg}`}>
        <Icon name={styles.icon} size="xs" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        {block.title && (
          <div className="mb-1 font-pixel text-[length:var(--typo-body)] font-semibold text-(--foreground)">
            {block.title}
          </div>
        )}
        <p className="font-pixel text-[length:var(--typo-body)] leading-relaxed text-(--foreground)/90">
          <InlineMarkdown text={block.text} entryHrefs={entryHrefs} />
        </p>
      </div>
    </aside>
  );
}
