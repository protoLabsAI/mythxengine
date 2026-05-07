"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * InlineMarkdown — renders the small Markdown subset used in rulebook
 * prose / callouts: `**bold**`, `` `code` ``, and `[text](entryId)`.
 *
 * The link form is *not* a URL — `entryId` must match an entry id in
 * the rulebook. The renderer turns it into a deep link to that entry's
 * deepest known location. Anything else (full URLs, etc.) is left as
 * plain text — keep authoring strict.
 *
 * No block-level constructs. Use `ContentBlock` variants for tables,
 * lists, headings, etc.; this is paragraph-internal only.
 */

interface InlineMarkdownProps {
  text: string;
  /**
   * Map of entry id → href, built once per rulebook render. Passed in
   * from the parent so this component stays purely about formatting.
   */
  entryHrefs: Map<string, string>;
}

/** Tokenize a single text run into segments by markdown delimiters. */
type Token =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; entryId: string };

/**
 * Hand-rolled tokenizer. Scans left-to-right; on each iteration tries
 * to match a `**…**`, `` `…` ``, or `[…](…)` token starting at the
 * cursor; otherwise emits one plain-text character.
 *
 * Plain-text characters are coalesced into a single `text` token at
 * the end so we don't render one element per character.
 */
function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let buffer = "";
  let i = 0;

  const flushText = () => {
    if (buffer.length > 0) {
      tokens.push({ kind: "text", text: buffer });
      buffer = "";
    }
  };

  while (i < input.length) {
    // Bold: **…**
    if (input.startsWith("**", i)) {
      const end = input.indexOf("**", i + 2);
      if (end !== -1) {
        flushText();
        tokens.push({ kind: "bold", text: input.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
    }
    // Code: `…`
    if (input[i] === "`") {
      const end = input.indexOf("`", i + 1);
      if (end !== -1) {
        flushText();
        tokens.push({ kind: "code", text: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    // Link: [text](entryId)
    if (input[i] === "[") {
      const closeBracket = input.indexOf("]", i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === "(") {
        const closeParen = input.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          flushText();
          tokens.push({
            kind: "link",
            text: input.slice(i + 1, closeBracket),
            entryId: input.slice(closeBracket + 2, closeParen),
          });
          i = closeParen + 1;
          continue;
        }
      }
    }
    buffer += input[i];
    i += 1;
  }
  flushText();
  return tokens;
}

export function InlineMarkdown({ text, entryHrefs }: InlineMarkdownProps): ReactNode {
  const tokens = tokenize(text);
  return (
    <>
      {tokens.map((tok, idx) => {
        switch (tok.kind) {
          case "text":
            return <Fragment key={idx}>{tok.text}</Fragment>;
          case "bold":
            return (
              <strong key={idx} className="font-semibold text-(--foreground)">
                {tok.text}
              </strong>
            );
          case "code":
            return (
              <code
                key={idx}
                className="rounded-sm bg-(--surface)/60 px-1 py-0.5 font-mono text-[0.95em] text-(--accent)"
              >
                {tok.text}
              </code>
            );
          case "link": {
            const href = entryHrefs.get(tok.entryId);
            if (!href) {
              // Unresolved link — render as plain text rather than a
              // dead anchor. Validation should have caught this; the
              // fallback keeps the page legible if it didn't.
              return <Fragment key={idx}>{tok.text}</Fragment>;
            }
            return (
              <Link
                key={idx}
                href={href}
                className="text-(--accent) underline decoration-(--accent)/40 underline-offset-2 hover:text-(--primary)"
              >
                {tok.text}
              </Link>
            );
          }
        }
      })}
    </>
  );
}
