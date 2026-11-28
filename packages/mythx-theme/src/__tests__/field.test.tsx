// @vitest-environment jsdom
/**
 * Field (#998): the label targets the control, aria-describedby lists only
 * the hint/error ids that are present, aria-invalid follows `error`, the
 * error is an alert, and `required` reaches the control.
 */

import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Field, Input, Select, Textarea } from "../components/index.js";

afterEach(cleanup);

describe("Field", () => {
  it("ties the label's htmlFor to the control's generated id", () => {
    render(
      <Field label="Name">
        <Input />
      </Field>
    );
    const input = screen.getByLabelText("Name");
    const label = screen.getByText("Name").closest("label");
    expect(input.id).toBeTruthy();
    expect(label?.getAttribute("for")).toBe(input.id);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("required")).toBe(false);
  });

  it("uses the id prop, else the child's own id", () => {
    render(
      <>
        <Field label="A" id="field-a">
          <Input />
        </Field>
        <Field label="B">
          <Input id="child-b" />
        </Field>
      </>
    );
    expect(screen.getByLabelText("A").id).toBe("field-a");
    expect(screen.getByLabelText("B").id).toBe("child-b");
  });

  it("lists the hint and error ids in aria-describedby", () => {
    render(
      <Field label="Name" id="n" hint="Up to 20 letters" error="Name is taken">
        <Input />
      </Field>
    );
    const input = screen.getByLabelText("Name");
    expect(input.getAttribute("aria-describedby")).toBe("n-hint n-error");
    expect(document.getElementById("n-hint")?.textContent).toBe("Up to 20 letters");
    expect(document.getElementById("n-error")?.textContent).toBe("Name is taken");
  });

  it("lists only the hint when there is no error, and keeps the child's own ids", () => {
    render(
      <Field label="Bio" id="bio" hint="Optional">
        <Textarea aria-describedby="extra" />
      </Field>
    );
    const textarea = screen.getByLabelText("Bio");
    expect(textarea.getAttribute("aria-describedby")).toBe("extra bio-hint");
    expect(textarea.hasAttribute("aria-invalid")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sets aria-invalid only when error is present, and the error is an alert", () => {
    const { rerender } = render(
      <Field label="Class" id="cls" error="Pick a class">
        <Select>
          <option value="">—</option>
        </Select>
      </Field>
    );
    const select = screen.getByLabelText("Class");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    const alert = screen.getByRole("alert");
    expect(alert.id).toBe("cls-error");
    expect(select.getAttribute("aria-describedby")).toBe("cls-error");

    rerender(
      <Field label="Class" id="cls">
        <Select>
          <option value="">—</option>
        </Select>
      </Field>
    );
    expect(select.hasAttribute("aria-invalid")).toBe(false);
    expect(select.hasAttribute("aria-describedby")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("marks the control required and aria-required", () => {
    render(
      <Field label="Name" required>
        <Input />
      </Field>
    );
    const input = screen.getByRole("textbox");
    expect(input.hasAttribute("required")).toBe(true);
    expect(input.getAttribute("aria-required")).toBe("true");
  });
});
