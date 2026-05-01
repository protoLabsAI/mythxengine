"use client";

import { useState, useCallback } from "react";
import { PixelButton } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";

export interface EntityEditorProps {
  worldId: string;
  entityType: string;
  entity: Record<string, unknown>;
  onSave: () => void;
  onCancel: () => void;
}

const labelClass = "text-[9px] text-(--foreground-muted) uppercase tracking-wider font-pixel";
const inputClass = cn(
  "bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
  "font-pixel text-[length:var(--typo-body)] text-(--foreground)",
  "w-full px-2 py-1.5 focus:outline-none focus:border-(--primary)/50"
);

/**
 * Render appropriate input for a given field value
 */
function FieldEditor({
  fieldKey: _fieldKey,
  value,
  onChange,
}: {
  fieldKey: string;
  value: unknown;
  onChange: (val: unknown) => void;
}) {
  if (typeof value === "string") {
    const isLong = value.length > 80;
    return isLong ? (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.min(Math.max(3, Math.ceil(value.length / 60)), 10)}
        className={cn(inputClass, "resize-y")}
      />
    ) : (
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      />
    );
  }

  if (typeof value === "number") {
    return (
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn(inputClass, "w-32")}
      />
    );
  }

  if (typeof value === "boolean") {
    return (
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={cn(
          "flex items-center gap-2 px-2 py-1.5 rounded-none border-2 font-pixel text-[length:var(--typo-body)]",
          value
            ? "border-(--success)/50 bg-(--success)/10 text-(--success)"
            : "border-(--foreground-muted)/30 bg-(--surface) text-(--foreground-muted)"
        )}
      >
        <Icon name={value ? "ui-check" : "ui-x"} size="xs" />
        {value ? "True" : "False"}
      </button>
    );
  }

  if (Array.isArray(value)) {
    // Array of strings: comma-separated input
    if (value.length === 0 || typeof value[0] === "string") {
      return (
        <input
          type="text"
          value={(value as string[]).join(", ")}
          onChange={(e) =>
            onChange(
              e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            )
          }
          placeholder="Comma-separated values"
          className={inputClass}
        />
      );
    }
    // Array of objects: JSON textarea
    return (
      <textarea
        value={JSON.stringify(value, null, 2)}
        onChange={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
          } catch {
            // Don't update on invalid JSON while user is typing
          }
        }}
        rows={Math.min(Math.max(4, value.length * 3), 12)}
        className={cn(inputClass, "resize-y font-mono text-[10px]")}
      />
    );
  }

  if (value != null && typeof value === "object") {
    return (
      <textarea
        value={JSON.stringify(value, null, 2)}
        onChange={(e) => {
          try {
            onChange(JSON.parse(e.target.value));
          } catch {
            // Don't update on invalid JSON while user is typing
          }
        }}
        rows={Math.min(Math.max(4, Object.keys(value).length * 2), 12)}
        className={cn(inputClass, "resize-y font-mono text-[10px]")}
      />
    );
  }

  // null / undefined / unknown — show as text
  return (
    <input
      type="text"
      value={value == null ? "" : String(value)}
      onChange={(e) => onChange(e.target.value || null)}
      className={inputClass}
    />
  );
}

/**
 * EntityEditor - Inline JSON-aware editor for world pack entities
 */
export function EntityEditor({ worldId, entityType, entity, onSave, onCancel }: EntityEditorProps) {
  const [fields, setFields] = useState<Record<string, unknown>>({ ...entity });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const entityId = entity.id as string | undefined;

  const updateField = useCallback((key: string, value: unknown) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entities/${entityId}?type=${entityType}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as Record<string, string>).error ?? "Save failed");
      }
      onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/worlds/${worldId}/entities/${entityId}?type=${entityType}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as Record<string, string>).error ?? "Delete failed");
      }
      onSave();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setSaving(false);
      setShowDeleteConfirm(false);
    }
  };

  const fieldKeys = Object.keys(fields);

  return (
    <div className={cn(pixelSurface, "rounded-none p-4")}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) uppercase">
          Edit {entityType.slice(0, -1)}
        </h3>
        <button onClick={onCancel} className="p-1 hover:bg-(--foreground-muted)/10 rounded-none">
          <Icon name="ui-x" size="sm" className="text-(--foreground-muted)" />
        </button>
      </div>

      {/* ID label (read-only) */}
      {entityId && (
        <div className="mb-3">
          <label className={labelClass}>ID</label>
          <div className="font-mono text-[10px] text-(--foreground-muted) mt-0.5 truncate">
            {entityId}
          </div>
        </div>
      )}

      {/* Fields */}
      <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
        {fieldKeys
          .filter((key) => key !== "id")
          .map((key) => (
            <div key={key}>
              <label className={labelClass}>{key.replace(/([A-Z])/g, " $1").trim()}</label>
              <div className="mt-0.5">
                <FieldEditor
                  fieldKey={key}
                  value={fields[key]}
                  onChange={(val) => updateField(key, val)}
                />
              </div>
            </div>
          ))}
      </div>

      {/* Error */}
      {error && (
        <div className="mt-3 p-2 bg-(--destructive)/10 border border-(--destructive)/30 rounded-none">
          <p className="text-[10px] font-pixel text-(--destructive)">{error}</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between mt-4 pt-3 border-t border-(--foreground-muted)/20">
        {/* Delete */}
        {showDeleteConfirm ? (
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-pixel text-(--destructive)">Delete?</span>
            <PixelButton
              onClick={handleDelete}
              disabled={saving}
              variant="pixel"
              className="px-2 py-1 text-[9px] bg-(--destructive) text-white"
            >
              Yes
            </PixelButton>
            <PixelButton
              onClick={() => setShowDeleteConfirm(false)}
              variant="pixel"
              className="px-2 py-1 text-[9px]"
            >
              No
            </PixelButton>
          </div>
        ) : (
          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="text-[9px] font-pixel text-(--destructive) hover:underline"
          >
            Delete
          </button>
        )}

        {/* Save / Cancel */}
        <div className="flex items-center gap-2">
          <PixelButton
            onClick={onCancel}
            variant="pixel"
            className="px-3 py-1.5 font-pixel text-[9px]"
          >
            Cancel
          </PixelButton>
          <PixelButton
            onClick={handleSave}
            disabled={saving}
            variant="pixel"
            className="px-3 py-1.5 font-pixel text-[9px]"
          >
            {saving ? "Saving..." : "Save"}
          </PixelButton>
        </div>
      </div>
    </div>
  );
}

export default EntityEditor;
