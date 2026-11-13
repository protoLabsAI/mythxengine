/**
 * Zod to JSON Schema conversion tests
 */

import { describe, it, expect } from "vitest";
import { z } from "zod";
import { zodToJsonSchema, getRequiredFields } from "../adapters/zod-to-json.js";

describe("zodToJsonSchema", () => {
  it("converts simple object schema", () => {
    const schema = z.object({
      name: z.string(),
      age: z.number(),
    });

    const jsonSchema = zodToJsonSchema(schema);

    expect(jsonSchema.type).toBe("object");
    expect(jsonSchema.properties).toBeDefined();
    expect((jsonSchema.properties as Record<string, unknown>).name).toEqual({
      type: "string",
    });
    expect((jsonSchema.properties as Record<string, unknown>).age).toEqual({
      type: "number",
    });
    expect(jsonSchema.required).toEqual(["name", "age"]);
  });

  it("handles optional fields", () => {
    const schema = z.object({
      required: z.string(),
      optional: z.string().optional(),
    });

    const jsonSchema = zodToJsonSchema(schema);

    expect(jsonSchema.required).toEqual(["required"]);
  });

  it("converts descriptions", () => {
    const schema = z.object({
      name: z.string().describe("The user's name"),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const nameSchema = (jsonSchema.properties as Record<string, unknown>)
      .name as Record<string, unknown>;

    expect(nameSchema.description).toBe("The user's name");
  });

  it("handles enums", () => {
    const schema = z.object({
      ability: z.enum(["STR", "AGI", "WIT", "CON"]),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const abilitySchema = (jsonSchema.properties as Record<string, unknown>)
      .ability as Record<string, unknown>;

    expect(abilitySchema.type).toBe("string");
    expect(abilitySchema.enum).toEqual(["STR", "AGI", "WIT", "CON"]);
  });

  it("handles union types", () => {
    const schema = z.object({
      difficulty: z.union([
        z.number(),
        z.enum(["EASY", "STANDARD", "HARD", "EXTREME"]),
      ]),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const difficultySchema = (jsonSchema.properties as Record<string, unknown>)
      .difficulty as Record<string, unknown>;

    // Should have anyOf/oneOf for union
    expect(
      difficultySchema.anyOf !== undefined || difficultySchema.oneOf !== undefined
    ).toBe(true);
  });

  it("handles arrays", () => {
    const schema = z.object({
      tags: z.array(z.string()),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const tagsSchema = (jsonSchema.properties as Record<string, unknown>)
      .tags as Record<string, unknown>;

    expect(tagsSchema.type).toBe("array");
    expect(tagsSchema.items).toEqual({ type: "string" });
  });

  it("removes $schema by default", () => {
    const schema = z.object({
      name: z.string(),
    });

    const jsonSchema = zodToJsonSchema(schema);

    expect(jsonSchema.$schema).toBeUndefined();
  });

  it("sets additionalProperties:false at the top level and on nested objects", () => {
    const schema = z.object({
      name: z.string(),
      nested: z.object({
        inner: z.string(),
      }),
    });

    const jsonSchema = zodToJsonSchema(schema);

    expect(jsonSchema.additionalProperties).toBe(false);

    const nestedSchema = (jsonSchema.properties as Record<string, unknown>)
      .nested as Record<string, unknown>;
    expect(nestedSchema.additionalProperties).toBe(false);
  });

  it("leaves passthrough/catchall/record objects open", () => {
    const schema = z.object({
      loose: z.looseObject({ a: z.string() }),
      caught: z.object({ b: z.string() }).catchall(z.number()),
      map: z.record(z.string(), z.number()),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const props = jsonSchema.properties as Record<string, Record<string, unknown>>;

    // passthrough/catchall emit their own additionalProperties, so it must
    // not be clobbered to `false`.
    expect(props.loose.additionalProperties).not.toBe(false);
    expect(props.caught.additionalProperties).toEqual({ type: "number" });
    // z.record has no `properties`, so it keeps its open additionalProperties.
    expect(props.map.additionalProperties).toEqual({ type: "number" });
    expect(props.map.properties).toBeUndefined();
  });

  it("keeps a .default() field in properties but out of required", () => {
    const schema = z.object({
      required: z.string(),
      withDefault: z.string().default("test"),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const props = jsonSchema.properties as Record<string, unknown>;

    expect(props.withDefault).toBeDefined();
    expect(jsonSchema.required).toEqual(["required"]);
  });

  it("emits prefixItems for tuples (draft 2020-12)", () => {
    const schema = z.object({
      pair: z.tuple([z.string(), z.number()]),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const pairSchema = (jsonSchema.properties as Record<string, unknown>)
      .pair as Record<string, unknown>;

    expect(pairSchema.prefixItems).toEqual([{ type: "string" }, { type: "number" }]);
    // draft 2020-12 tuples use prefixItems, not an array-form `items`.
    expect(Array.isArray(pairSchema.items)).toBe(false);
  });

  it("does not mangle a field literally named `properties`", () => {
    // The `properties` field is a MAP of field schemas, not a schema node:
    // the lockdown walk must never write `additionalProperties` into it.
    const schema = z.object({
      properties: z.object({ a: z.string() }),
      type: z.string(),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const props = jsonSchema.properties as Record<string, Record<string, unknown>>;

    // The properties map holds exactly the two declared fields — no stray
    // `additionalProperties` key leaked into it.
    expect(Object.keys(props).sort()).toEqual(["properties", "type"]);

    // The object itself is still locked down.
    expect(jsonSchema.additionalProperties).toBe(false);
    // ...and so is the nested object that the `properties` field describes.
    expect(props.properties.additionalProperties).toBe(false);
    // The plain string field is untouched (no additionalProperties added).
    expect(props.type).toEqual({ type: "string" });
  });

  it("leaves a `.default()` value's data untouched", () => {
    // A default that happens to contain a `properties` key is DATA, not a
    // schema node; the walk must not descend into it and add keywords.
    const schema = z.object({
      cfg: z
        .object({ properties: z.record(z.string(), z.number()) })
        .default({ properties: { x: 1 } }),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const props = jsonSchema.properties as Record<string, Record<string, unknown>>;

    expect(props.cfg.default).toEqual({ properties: { x: 1 } });
  });

  it("locks down objects nested in arrays, unions, and tuples", () => {
    const schema = z.object({
      arr: z.array(z.object({ a: z.string() })),
      uni: z.union([z.object({ b: z.string() }), z.string()]),
      tup: z.tuple([z.object({ c: z.string() }), z.number()]),
    });

    const jsonSchema = zodToJsonSchema(schema);
    const props = jsonSchema.properties as Record<string, Record<string, unknown>>;

    const arrItems = props.arr.items as Record<string, unknown>;
    expect(arrItems.additionalProperties).toBe(false);

    const uniBranch = (props.uni.anyOf as Array<Record<string, unknown>>)[0];
    expect(uniBranch.additionalProperties).toBe(false);

    const tupFirst = (props.tup.prefixItems as Array<Record<string, unknown>>)[0];
    expect(tupFirst.additionalProperties).toBe(false);
  });
});

describe("getRequiredFields", () => {
  it("returns required fields from object schema", () => {
    const schema = z.object({
      required1: z.string(),
      required2: z.number(),
      optional: z.string().optional(),
    });

    const required = getRequiredFields(schema);

    expect(required).toContain("required1");
    expect(required).toContain("required2");
    expect(required).not.toContain("optional");
  });

  it("handles default values as not required", () => {
    const schema = z.object({
      required: z.string(),
      withDefault: z.string().default("test"),
    });

    const required = getRequiredFields(schema);

    expect(required).toContain("required");
    expect(required).not.toContain("withDefault");
  });

  it("returns empty array for non-object schemas", () => {
    const schema = z.string();

    const required = getRequiredFields(schema);

    expect(required).toEqual([]);
  });
});
