"use client";

/**
 * EntityRenderErrorBoundary
 *
 * Catches render-time errors from the type-specific EntityPage so a
 * single bad entity doesn't take down the whole WorldBrowser. Logs
 * the entityType, entityId, and a serialized snapshot of the entity
 * to the console so the next crash hands us the full context.
 *
 * Debugging tip: open the browser devtools Console to see the
 * `[EntityRenderErrorBoundary]` group when an error fires.
 */

import { Component, type ReactNode, type ErrorInfo } from "react";

export interface EntityRenderErrorBoundaryProps {
  /** Active entity type (plural). Logged on error. */
  entityType: string;
  /** Entity id. Logged on error. */
  entityId: string | undefined;
  /** Full entity payload — serialized for the console group. */
  entity: Record<string, unknown> | null | undefined;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class EntityRenderErrorBoundary extends Component<EntityRenderErrorBoundaryProps, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const { entityType, entityId, entity } = this.props;
    // Group the diagnostics so the console shows them folded together
    // — easier to copy-paste back into a bug report.
    console.group(
      `[EntityRenderErrorBoundary] ${entityType}/${entityId ?? "<no-id>"} render failed`
    );
    console.error("Error:", error.message);
    console.error("Stack:", error.stack);
    console.error("Component stack:", info.componentStack);
    console.error("Entity payload:", entity);
    if (entity) {
      // Per-key shape summary so we can spot the field that's the wrong
      // type at a glance without scrolling the full payload.
      const summary: Record<string, string> = {};
      for (const [k, v] of Object.entries(entity)) {
        if (v === null) summary[k] = "null";
        else if (Array.isArray(v))
          summary[k] =
            `array[${v.length}]${v.length > 0 ? ` of ${typeof v[0] === "object" ? `object{${Object.keys(v[0] ?? {}).join(",")}}` : typeof v[0]}` : ""}`;
        else if (typeof v === "object") summary[k] = `object{${Object.keys(v).join(",")}}`;
        else summary[k] = typeof v;
      }
      console.error("Field shapes:", summary);
    }
    console.groupEnd();
  }

  /**
   * Reset on entityId change — when the user navigates to a different
   * entry after an error, we want the new page to render fresh, not
   * stay stuck on the error fallback.
   */
  componentDidUpdate(prev: EntityRenderErrorBoundaryProps): void {
    if (this.state.error && prev.entityId !== this.props.entityId) {
      this.setState({ error: null });
    }
  }

  render(): ReactNode {
    if (this.state.error) {
      const { entityType, entityId } = this.props;
      return (
        <div
          role="alert"
          className="m-3 border-2 border-(--destructive)/50 bg-(--destructive)/5 p-3"
        >
          <p className="font-pixel text-[10px] uppercase tracking-wider text-(--destructive) mb-2">
            Render error
          </p>
          <p className="font-pixel text-[8px] text-(--foreground)">
            {entityType}/{entityId ?? "<no-id>"}
          </p>
          <p className="font-pixel text-[8px] text-(--foreground-muted) mt-2 leading-relaxed">
            {this.state.error.message}
          </p>
          <p className="font-pixel text-[7px] text-(--foreground-muted)/70 mt-2 italic">
            Open the browser devtools Console for the full stack and entity payload.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}
