"use client";

import { useState, useCallback, useEffect, useId, useMemo, type AriaAttributes } from "react";
import { Button, Field, Icon } from "@mythxengine/glyphkit";
import { cn } from "@/lib/utils";
import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";
import { useEntitySchema, type FieldSchema } from "@/hooks/useEntitySchema";

export interface EntityEditorProps {
  worldId: string;
  entityType: string;
  entity: Record<string, unknown>;
  onSave: () => void;
  onCancel: () => void;
  /**
   * Notified whenever the editor's dirty state changes. Lets the parent
   * (WorldBrowser) intercept TOC clicks / prev-next while edits are
   * pending so the user gets a confirm prompt instead of silently
   * losing work.
   */
  onDirtyChange?: (dirty: boolean) => void;
}

const inputClass = cn(
  "bg-(--surface) border-2 border-(--foreground-muted)/30 rounded-none",
  "font-pixel text-[length:var(--typo-body)] text-(--foreground)",
  "w-full px-2 py-1.5 focus:outline-none focus:border-(--primary)/50"
);

/**
 * The schema-aware "type" we render an editor for. Drives both the
 * input widget and the value coercion at save time. Null-valued fields
 * are special — they need a type before they have a useful editor;
 * users pick one via the inline type-selector.
 */
type FieldType = "string" | "number" | "boolean" | "array" | "object" | "null";

function detectType(value: unknown): FieldType {
  if (value === null || value === undefined) return "null";
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) return "array";
  if (typeof value === "object") return "object";
  return "string";
}

function defaultValueFor(type: FieldType): unknown {
  switch (type) {
    case "string":
      return "";
    case "number":
      return 0;
    case "boolean":
      return false;
    case "array":
      return [];
    case "object":
      return {};
    case "null":
      return null;
  }
}

/**
 * Accessibility props GlyphKit `Field` injects into its child. FieldEditor
 * is that child, so it forwards them to whichever control it renders.
 */
interface FieldControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
  "aria-required"?: AriaAttributes["aria-required"];
  required?: boolean;
}

/**
 * Render appropriate input for a given field value. Re-renders when
 * the user changes the field's type via the type-selector — null fields
 * gain a real editor as soon as a type is chosen.
 */
function FieldEditor({
  fieldKey: _fieldKey,
  labelId,
  value,
  onChange,
  onTypeChange,
  fieldSchema,
  required,
  ...a11y
}: FieldControlProps & {
  fieldKey: string;
  /** Id of the Field label's text, used to name the null-field type-selector group. */
  labelId: string;
  value: unknown;
  onChange: (val: unknown) => void;
  onTypeChange?: (newType: FieldType) => void;
  /**
   * JSON Schema for this field, when available. Drives type-aware
   * widgets (enum dropdown, number range hints) and inline validation
   * cues. Optional because not every field has a registered schema —
   * pack-authored extra fields fall through to the type-detected
   * widget.
   */
  fieldSchema?: FieldSchema;
}) {
  const type = detectType(value);
  // Form controls take every injected prop. The boolean toggle and the
  // type-selector group take only the id and description link: native
  // `required` and `aria-required` aren't valid on a button or a group.
  const controlProps = { ...a11y, required };
  const linkProps = { id: a11y.id, "aria-describedby": a11y["aria-describedby"] };

  // Schema-driven enum dropdown — wins over the freeform string input
  // when the schema constrains the value to a known set. Surfaces both
  // string and number enums via a `<select>`; coerces the option value
  // back to its original primitive on change.
  //
  // Uses the option's array INDEX (not String(opt)) as the <option>'s
  // value/key. Stringified values can collide (eg. enum [1, "1"] —
  // both serialize to "1"), and the previous indexOf-by-String match
  // always picked the first occurrence, silently flipping a "1" to a
  // 1 (or vice versa). Index keys preserve identity, and the onChange
  // handler maps back to the original option by parsing the index.
  if (fieldSchema?.enum && fieldSchema.enum.length > 0) {
    const options = fieldSchema.enum;
    const currentIndex = options.findIndex((opt) => opt === value);
    return (
      <select
        {...controlProps}
        value={currentIndex === -1 ? "" : String(currentIndex)}
        onChange={(e) => {
          const idx = Number(e.target.value);
          if (Number.isInteger(idx) && idx >= 0 && idx < options.length) {
            onChange(options[idx]);
          }
        }}
        className={inputClass}
      >
        {currentIndex === -1 && (
          // The current value isn't in the enum (eg. legacy data).
          // Surface it as a disabled placeholder so the user sees what
          // they have without it silently disappearing into empty-state.
          <option value="" disabled>
            {value == null ? "—" : String(value)}
          </option>
        )}
        {options.map((opt, idx) => (
          <option key={idx} value={String(idx)}>
            {String(opt)}
          </option>
        ))}
      </select>
    );
  }

  // Null fields get a type-selector so the user can declare the field's
  // intent before typing. Without this, the previous editor coerced
  // anything typed into a string — a null number field becoming the
  // string "42" silently broke downstream consumers.
  if (type === "null") {
    return (
      // A label element can't name a group via `for`, so the group points at the
      // label text's own id instead.
      <div
        role="group"
        {...linkProps}
        aria-labelledby={labelId}
        className="flex items-center gap-2"
      >
        <span className="font-pixel text-[8px] text-(--foreground-muted)/60 italic">empty —</span>
        {(["string", "number", "boolean", "array", "object"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onTypeChange?.(t)}
            className={cn(
              "px-2 py-0.5 font-pixel text-[8px] uppercase border rounded-none",
              "border-(--foreground-muted)/30 text-(--foreground-muted)",
              "hover:bg-(--primary)/10 hover:border-(--primary)/40 hover:text-(--primary)"
            )}
            title={`Set this field to a ${t} value`}
          >
            {t}
          </button>
        ))}
      </div>
    );
  }

  if (type === "string") {
    const sval = value as string;
    const isLong = sval.length > 80;
    return isLong ? (
      <textarea
        {...controlProps}
        value={sval}
        onChange={(e) => onChange(e.target.value)}
        rows={Math.min(Math.max(3, Math.ceil(sval.length / 60)), 10)}
        className={cn(inputClass, "resize-y")}
      />
    ) : (
      <input
        {...controlProps}
        type="text"
        value={sval}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass}
      />
    );
  }

  if (type === "number") {
    return (
      <NumberInput
        {...controlProps}
        value={value as number}
        onChange={onChange}
        className={cn(inputClass, "w-32")}
      />
    );
  }

  if (type === "boolean") {
    const bval = value as boolean;
    return (
      <button
        {...linkProps}
        type="button"
        // The Field label names the toggle, so the state rides on
        // aria-pressed rather than only in the visible True/False text.
        aria-pressed={bval}
        onClick={() => onChange(!bval)}
        className={cn(
          "flex items-center gap-2 px-2 py-1.5 rounded-none border-2 font-pixel text-[length:var(--typo-body)]",
          bval
            ? "border-(--success)/50 bg-(--success)/10 text-(--success)"
            : "border-(--foreground-muted)/30 bg-(--surface) text-(--foreground-muted)"
        )}
      >
        <Icon name={bval ? "ui-check" : "ui-x"} size="xs" />
        {bval ? "True" : "False"}
      </button>
    );
  }

  if (type === "array") {
    const arr = value as unknown[];
    // Array of strings → comma-separated input
    if (arr.length === 0 || typeof arr[0] === "string") {
      return (
        <input
          {...controlProps}
          type="text"
          value={(arr as string[]).join(", ")}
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
    // Array of objects → JSON textarea
    return (
      <JsonTextarea
        {...controlProps}
        value={arr}
        onChange={onChange}
        rows={Math.min(Math.max(4, arr.length * 3), 12)}
      />
    );
  }

  if (type === "object") {
    const obj = value as Record<string, unknown>;
    return (
      <JsonTextarea
        {...controlProps}
        value={obj}
        onChange={onChange}
        rows={Math.min(Math.max(4, Object.keys(obj).length * 2), 12)}
      />
    );
  }

  return null;
}

/**
 * Number input that keeps the raw text while the user edits. A cleared
 * field stays empty instead of becoming 0 (`Number("")` is 0), and only
 * text that parses as a finite number is emitted upstream — so a blank
 * never lands in the stored entity as a 0. The last valid number stays
 * the field's value until a new one is typed.
 */
function NumberInput({
  value,
  onChange,
  className,
  ...controlProps
}: FieldControlProps & {
  value: number;
  onChange: (val: unknown) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string>(() => String(value));

  // Re-sync from the prop only when it no longer matches the draft (eg.
  // a different entity loaded), so an in-progress "1." or "" isn't
  // clobbered by the value the draft itself just emitted.
  useEffect(() => {
    setDraft((prev) => (prev.trim() !== "" && Number(prev) === value ? prev : String(value)));
  }, [value]);

  return (
    <input
      {...controlProps}
      type="number"
      value={draft}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (next.trim() === "") return;
        const parsed = Number(next);
        if (Number.isFinite(parsed)) onChange(parsed);
      }}
      onBlur={() => {
        // Leaving a blank field restores the last valid number, so the
        // field never shows empty while the stored value is still set.
        if (draft.trim() === "") setDraft(String(value));
      }}
      className={className}
    />
  );
}

/**
 * JSON textarea with local draft state. The previous implementation
 * bound the textarea value to `JSON.stringify(parsed)` and called
 * `onChange(JSON.parse(text))` — when the parse failed (mid-keystroke
 * on `{"foo`), we caught the error and discarded the input. Then on
 * the next render the parent's untouched value stringified back into
 * the textarea, wiping the user's progress.
 *
 * Fix: hold the raw text in local state. Commit to the parent only
 * when the parse succeeds. Sync from props when the upstream value
 * changes from outside our control (eg. a different entity prop).
 */
function JsonTextarea({
  value,
  onChange,
  rows,
  ...controlProps
}: FieldControlProps & {
  value: unknown;
  onChange: (val: unknown) => void;
  rows: number;
}) {
  const serialize = (v: unknown) => JSON.stringify(v, null, 2);
  const [draft, setDraft] = useState<string>(() => serialize(value));
  const [parseError, setParseError] = useState(false);

  // Sync from prop only when the externally-provided value changes
  // shape (eg. parent updated, different entity loaded). Compare on
  // serialized form so unrelated re-renders that keep the same data
  // don't clobber an in-progress edit.
  const upstream = useMemo(() => serialize(value), [value]);
  useEffect(() => {
    setDraft(upstream);
    setParseError(false);
  }, [upstream]);

  return (
    <textarea
      {...controlProps}
      value={draft}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        try {
          const parsed = JSON.parse(next);
          setParseError(false);
          onChange(parsed);
        } catch {
          // Mid-typing — keep the draft as-is, mark visual error,
          // don't propagate to parent until valid.
          setParseError(true);
        }
      }}
      rows={rows}
      className={cn(
        inputClass,
        "resize-y font-mono text-[10px]",
        parseError && "border-(--destructive)/60"
      )}
    />
  );
}

/**
 * EntityEditor — Inline JSON-aware editor for world pack entities.
 *
 * Three audit fixes layered in:
 *   - Null fields offer a type-selector before becoming editable so a
 *     formerly-numeric null doesn't silently become the string "42"
 *     when the user types a number (audit #5).
 *   - Tracks dirty state and surfaces it via `onDirtyChange` so the
 *     parent can guard against TOC navigation losing edits, and shows
 *     an inline "discard?" confirm on Cancel (audit #6).
 *   - "+ Add field" footer button lets users add fields the entity
 *     doesn't yet have, with a small name+type form (audit #7).
 */
export function EntityEditor({
  worldId,
  entityType,
  entity,
  onSave,
  onCancel,
  onDirtyChange,
}: EntityEditorProps) {
  const labelIdPrefix = `entity-field-label${useId()}`;
  const [fields, setFields] = useState<Record<string, unknown>>({ ...entity });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showAddField, setShowAddField] = useState(false);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<FieldType>("string");

  const entityId = entity.id as string | undefined;

  // Schema-driven widget hints. Loads asynchronously; missing entries
  // fall through to the value-detected widget so the editor still
  // works while the schema fetch is in flight or for pack-authored
  // extra fields not in the canonical schema.
  const { schema: entitySchema } = useEntitySchema(worldId, entityType);

  // Reset all local editor state whenever the entity prop changes
  // (eg. user clicks a different entry while the editor is mounted).
  // Otherwise the previous fields/draft state would persist and the
  // user would see stale data overlaid on the new entity. The
  // serialized snapshot keeps this from re-running on every render
  // when the parent re-renders without actually changing the data.
  const entitySnapshot = useMemo(() => JSON.stringify(entity), [entity]);
  useEffect(() => {
    setFields({ ...entity });
    setError(null);
    setSaving(false);
    setShowDeleteConfirm(false);
    setShowCancelConfirm(false);
    setShowAddField(false);
    setNewFieldName("");
    setNewFieldType("string");
    // entitySnapshot intentionally drives this — equivalent to `entity`
    // by value but stable across re-renders that don't change content.
  }, [entity, entitySnapshot]);

  // Track dirty by deep-comparing the editor's working copy against the
  // entity prop. JSON.stringify is good enough for the data shapes we
  // edit (no functions, no cycles, no BigInts) and keeps state simple.
  const isDirty = useMemo(() => {
    return JSON.stringify(fields) !== entitySnapshot;
  }, [fields, entitySnapshot]);

  // Notify the parent on every dirty-state transition. WorldBrowser uses
  // this to decide whether TOC clicks / prev-next need a confirm prompt.
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Always clear dirty on unmount so a parent that subscribed doesn't
  // get stuck in a "dirty but editor is gone" state.
  useEffect(() => {
    return () => onDirtyChange?.(false);
  }, [onDirtyChange]);

  const updateField = useCallback((key: string, value: unknown) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  /** Replace a null-valued field with the default for its newly-chosen type. */
  const recastField = useCallback((key: string, type: FieldType) => {
    setFields((prev) => ({ ...prev, [key]: defaultValueFor(type) }));
  }, []);

  const handleAddField = useCallback(() => {
    const name = newFieldName.trim();
    if (!name) return;
    setFields((prev) => {
      // Don't clobber an existing field if the user picks a colliding name.
      if (Object.prototype.hasOwnProperty.call(prev, name)) return prev;
      return { ...prev, [name]: defaultValueFor(newFieldType) };
    });
    setNewFieldName("");
    setNewFieldType("string");
    setShowAddField(false);
  }, [newFieldName, newFieldType]);

  // Ids are pack-authored, so a `/` or `?` in one must not reshape the
  // route or the query string.
  const entityUrl = `/api/worlds/${encodeURIComponent(worldId)}/entities/${encodeURIComponent(
    String(entityId)
  )}?type=${encodeURIComponent(entityType)}`;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(entityUrl, {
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
      const res = await fetch(entityUrl, {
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

  const handleCancelClick = useCallback(() => {
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      onCancel();
    }
  }, [isDirty, onCancel]);

  const handleCancelConfirm = useCallback(() => {
    setShowCancelConfirm(false);
    onCancel();
  }, [onCancel]);

  const fieldKeys = Object.keys(fields);

  return (
    <div className={cn(pixelSurface, "rounded-none p-4")}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-pixel text-[length:var(--typo-heading)] text-(--foreground) uppercase">
          Edit {entityType.slice(0, -1)}
          {isDirty && (
            <span className="ml-2 text-(--warning)" title="Unsaved changes">
              ●
            </span>
          )}
        </h3>
        <button
          onClick={handleCancelClick}
          className="p-1 hover:bg-(--foreground-muted)/10 rounded-none"
          title={isDirty ? "Discard changes" : "Close"}
        >
          <Icon name="ui-x" size="sm" className="text-(--foreground-muted)" />
        </button>
      </div>

      {/* ID label (read-only) */}
      {entityId && (
        <Field label="ID" className="mb-3">
          <output className="block font-mono text-[10px] text-(--foreground-muted) truncate">
            {entityId}
          </output>
        </Field>
      )}

      {/* Fields */}
      <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
        {fieldKeys
          .filter((key) => key !== "id")
          .map((key, index) => {
            // Indexed, not keyed: field names may hold spaces, which would
            // split an aria-labelledby id list.
            const labelId = `${labelIdPrefix}-${index}`;
            const fieldSchema = entitySchema.properties[key];
            const isRequired = fieldSchema?.required === true;
            return (
              <Field
                key={key}
                label={<span id={labelId}>{key.replace(/([A-Z])/g, " $1").trim()}</span>}
                hint={fieldSchema?.description}
                required={isRequired}
              >
                <FieldEditor
                  fieldKey={key}
                  labelId={labelId}
                  value={fields[key]}
                  onChange={(val) => updateField(key, val)}
                  onTypeChange={(newType) => recastField(key, newType)}
                  fieldSchema={fieldSchema}
                />
              </Field>
            );
          })}

        {/* Add-field form / button */}
        {showAddField ? (
          <div className="border border-dashed border-(--primary)/40 p-3 bg-(--primary)/5">
            <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-end">
              <Field label="Field name">
                <input
                  type="text"
                  autoFocus
                  value={newFieldName}
                  onChange={(e) => setNewFieldName(e.target.value)}
                  placeholder="e.g. goals"
                  className={inputClass}
                />
              </Field>
              <Field label="Type">
                <select
                  value={newFieldType}
                  onChange={(e) => setNewFieldType(e.target.value as FieldType)}
                  className={cn(inputClass, "w-28")}
                >
                  <option value="string">string</option>
                  <option value="number">number</option>
                  <option value="boolean">boolean</option>
                  <option value="array">array</option>
                  <option value="object">object</option>
                </select>
              </Field>
              <Button
                onClick={handleAddField}
                disabled={!newFieldName.trim()}
                variant="pixel"
                className="px-2 py-1.5 font-pixel text-[length:var(--typo-label)]"
              >
                Add
              </Button>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddField(false);
                setNewFieldName("");
              }}
              className="mt-2 font-pixel text-[8px] text-(--foreground-muted) hover:underline"
            >
              cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowAddField(true)}
            className={cn(
              "w-full flex items-center justify-center gap-1.5 py-2",
              "border border-dashed border-(--foreground-muted)/30",
              "font-pixel text-[9px] text-(--foreground-muted)",
              "hover:border-(--primary)/50 hover:text-(--primary) hover:bg-(--primary)/5"
            )}
          >
            <Icon name="ui-plus" size="xs" />
            Add field
          </button>
        )}
      </div>

      {/* Error */}
      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-3 p-2 bg-(--destructive)/10 border border-(--destructive)/30 rounded-none"
        >
          <p className="text-[10px] font-pixel text-(--destructive)">{error}</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between mt-4 pt-3 border-t border-(--foreground-muted)/20">
        {/* Delete */}
        {showDeleteConfirm ? (
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-pixel text-(--destructive)">Delete?</span>
            <Button
              onClick={handleDelete}
              disabled={saving}
              variant="pixel"
              className="px-2 py-1 text-[length:var(--typo-label)] bg-(--destructive) text-white"
            >
              Yes
            </Button>
            <Button
              onClick={() => setShowDeleteConfirm(false)}
              variant="secondary"
              className="px-2 py-1 text-[length:var(--typo-label)]"
            >
              No
            </Button>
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
          {showCancelConfirm ? (
            <>
              <span className="font-pixel text-[8px] text-(--warning)">Discard changes?</span>
              <Button
                onClick={handleCancelConfirm}
                variant="pixel"
                className="px-3 py-1.5 font-pixel text-[length:var(--typo-label)] text-(--destructive)"
              >
                Discard
              </Button>
              <Button
                onClick={() => setShowCancelConfirm(false)}
                variant="secondary"
                className="px-3 py-1.5 font-pixel text-[length:var(--typo-label)]"
              >
                Keep editing
              </Button>
            </>
          ) : (
            <>
              <Button
                onClick={handleCancelClick}
                variant="secondary"
                className="px-3 py-1.5 font-pixel text-[length:var(--typo-label)]"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving}
                variant="pixel"
                className="px-3 py-1.5 font-pixel text-[length:var(--typo-label)]"
              >
                {saving ? "Saving..." : "Save"}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default EntityEditor;
