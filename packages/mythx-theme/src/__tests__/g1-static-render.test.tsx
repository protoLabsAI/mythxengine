/**
 * SSR render tests for the G1 static-parity components. Everything here
 * must render meaningful, accessible markup with react-dom/server in a
 * plain node environment — these components have no motion runtime and no
 * client-only requirements for first paint.
 *
 * Interaction behavior (clicks, keyboard) lives in g1-behavior.test.tsx
 * (jsdom).
 */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Progress } from "../components/Progress.js";
import { Spinner } from "../components/Spinner.js";
import { Chip } from "../components/Chip.js";
import { Avatar, AvatarGroup, avatarColor } from "../components/Avatar.js";
import { Switch } from "../components/Switch.js";
import { Alert } from "../components/Alert.js";
import { Kbd } from "../components/Kbd.js";
import { EmptyState } from "../components/EmptyState.js";
import { Stat } from "../components/Stat.js";
import { RadioGroup } from "../components/RadioGroup.js";
import { Toggle } from "../components/Toggle.js";
import { ToggleGroup } from "../components/ToggleGroup.js";

describe("Progress", () => {
  it("renders a determinate progressbar with aria values", () => {
    const html = renderToStaticMarkup(<Progress value={62} label="HP" showValue />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="62"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-label="HP"');
    expect(html).toContain("HP");
    expect(html).toContain("62%");
    expect(html).toContain("width:62%");
  });

  it("renders indeterminate without aria-valuenow, with the sweep animation", () => {
    const html = renderToStaticMarkup(<Progress label="Loading" />);
    expect(html).not.toContain("aria-valuenow");
    expect(html).toContain("glyphkit-progress-sweep");
  });

  it("renders pixel-segment mode with the requested number of segments", () => {
    const html = renderToStaticMarkup(<Progress value={3} max={9} segments={9} label="Stress" />);
    // 9 segment divs inside the progressbar track
    const track = html.slice(html.indexOf('role="progressbar"'));
    expect(track.match(/flex-1/g)).toHaveLength(9);
    expect(html).toContain('aria-valuemax="9"');
  });

  it("clamps out-of-range values", () => {
    const html = renderToStaticMarkup(<Progress value={150} />);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain("width:100%");
  });
});

describe("Spinner", () => {
  it("renders a status with the pixel-spin animation and default label", () => {
    const html = renderToStaticMarkup(<Spinner />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-label="Loading"');
    expect(html).toContain("pixel-spin");
  });

  it("accepts a custom label", () => {
    const html = renderToStaticMarkup(<Spinner label="Summoning" size="lg" />);
    expect(html).toContain('aria-label="Summoning"');
  });
});

describe("Chip", () => {
  it("renders content without a dismiss button by default", () => {
    const html = renderToStaticMarkup(<Chip variant="warning">cursed</Chip>);
    expect(html).toContain("cursed");
    expect(html).not.toContain("<button");
  });

  it("renders a labelled dismiss button when onDismiss is set", () => {
    const html = renderToStaticMarkup(
      <Chip onDismiss={() => {}} dismissLabel="Remove cursed">
        cursed
      </Chip>
    );
    expect(html).toContain("<button");
    expect(html).toContain('aria-label="Remove cursed"');
  });
});

describe("Avatar", () => {
  it("renders initials with the deterministic hashed color", () => {
    const html = renderToStaticMarkup(<Avatar name="Kestrel Vane" />);
    expect(html).toContain("KV");
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Kestrel Vane"');
    expect(html).toContain(`background-color:${avatarColor("Kestrel Vane")}`);
  });

  it("is deterministic: same name, same color", () => {
    expect(avatarColor("Moss Harrow")).toBe(avatarColor("Moss Harrow"));
  });

  it("renders the image when src is provided", () => {
    const html = renderToStaticMarkup(<Avatar name="Pell" src="/pell.png" />);
    expect(html).toContain("<img");
    expect(html).toContain('src="/pell.png"');
    expect(html).not.toContain(">P</span>");
  });

  it("AvatarGroup collapses overflow into a +N block", () => {
    const html = renderToStaticMarkup(
      <AvatarGroup max={2}>
        <Avatar name="A One" />
        <Avatar name="B Two" />
        <Avatar name="C Three" />
        <Avatar name="D Four" />
      </AvatarGroup>
    );
    expect(html).toContain("+2");
    expect(html).toContain('aria-label="2 more"');
    expect(html).not.toContain("CT"); // third avatar not rendered
  });
});

describe("Switch", () => {
  it("renders role=switch reflecting defaultChecked", () => {
    const on = renderToStaticMarkup(<Switch defaultChecked label="Scanlines" />);
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain("Scanlines");
    const off = renderToStaticMarkup(<Switch label="Scanlines" />);
    expect(off).toContain('aria-checked="false"');
  });
});

describe("Alert", () => {
  it("uses role=alert for error/warning and role=status otherwise", () => {
    expect(renderToStaticMarkup(<Alert variant="error">boom</Alert>)).toContain('role="alert"');
    expect(renderToStaticMarkup(<Alert variant="warning">uh oh</Alert>)).toContain('role="alert"');
    expect(renderToStaticMarkup(<Alert variant="info">fyi</Alert>)).toContain('role="status"');
    expect(renderToStaticMarkup(<Alert variant="success">done</Alert>)).toContain('role="status"');
  });

  it("renders title, default icon, and dismiss button", () => {
    const html = renderToStaticMarkup(
      <Alert variant="warning" title="Low torch" onDismiss={() => {}}>
        The light is fading.
      </Alert>
    );
    expect(html).toContain("Low torch");
    expect(html).toContain("The light is fading.");
    expect(html).toContain("<svg"); // default variant glyph
    expect(html).toContain('aria-label="Dismiss"');
  });

  it("hides the icon when icon={null}", () => {
    const html = renderToStaticMarkup(<Alert icon={null}>plain</Alert>);
    expect(html).not.toContain("<svg");
  });
});

describe("Kbd", () => {
  it("renders a semantic <kbd>", () => {
    const html = renderToStaticMarkup(<Kbd>Esc</Kbd>);
    expect(html).toContain("<kbd");
    expect(html).toContain("Esc");
  });
});

describe("EmptyState", () => {
  it("renders icon/title/description/action", () => {
    const html = renderToStaticMarkup(
      <EmptyState
        icon={<span>☠</span>}
        title="No results"
        description="Try a different incantation."
        action={<button type="button">Clear</button>}
      />
    );
    expect(html).toContain("No results");
    expect(html).toContain("Try a different incantation.");
    expect(html).toContain("Clear");
  });

  it("arcade variant blinks the action slot", () => {
    const html = renderToStaticMarkup(
      <EmptyState variant="arcade" title="GAME OVER" action={<span>INSERT COIN</span>} />
    );
    expect(html).toContain("INSERT COIN");
    expect(html).toContain("animate-pixel-blink");
    expect(html).toContain("effect-scanlines");
  });
});

describe("Stat", () => {
  it("renders label + value and an up delta in the success color", () => {
    const html = renderToStaticMarkup(<Stat label="Gold" value={412} delta={35} />);
    expect(html).toContain("Gold");
    expect(html).toContain("412");
    expect(html).toContain("▲");
    expect(html).toContain("+35");
    expect(html).toContain("--success");
  });

  it("renders a down delta in the error color and flat as muted", () => {
    const down = renderToStaticMarkup(<Stat label="HP" value="17/24" delta={-3} />);
    expect(down).toContain("▼");
    expect(down).toContain("-3");
    expect(down).toContain("--error");
    const flat = renderToStaticMarkup(<Stat label="XP" value={0} delta={0} />);
    expect(flat).toContain("◆");
    expect(flat).toContain('aria-label="no change"');
  });

  it("omits the delta row when delta is undefined", () => {
    const html = renderToStaticMarkup(<Stat label="Gold" value={412} />);
    expect(html).not.toContain("▲");
    expect(html).not.toContain("▼");
  });
});

const RADIO_OPTIONS = [
  { value: "controlled", label: "Controlled" },
  { value: "risky", label: "Risky" },
  { value: "desperate", label: "Desperate", disabled: true },
];

describe("RadioGroup", () => {
  it("renders radiogroup + radios with roving tabindex on the selection", () => {
    const html = renderToStaticMarkup(
      <RadioGroup aria-label="Position" options={RADIO_OPTIONS} defaultValue="risky" />
    );
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html).toContain('aria-checked="true"');
    // exactly one tab stop
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
    // disabled option renders a real disabled button
    expect(html).toContain("disabled");
  });

  it("falls back to the first enabled option as tab stop when nothing selected", () => {
    const html = renderToStaticMarkup(<RadioGroup aria-label="Position" options={RADIO_OPTIONS} />);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).not.toContain('aria-checked="true"');
  });
});

describe("Toggle", () => {
  it("renders aria-pressed reflecting defaultPressed", () => {
    expect(renderToStaticMarkup(<Toggle defaultPressed>Grid</Toggle>)).toContain(
      'aria-pressed="true"'
    );
    expect(renderToStaticMarkup(<Toggle>Grid</Toggle>)).toContain('aria-pressed="false"');
  });
});

const GROUP_ITEMS = [
  { value: "map", label: "Map" },
  { value: "log", label: "Log" },
  { value: "party", label: "Party" },
];

describe("ToggleGroup", () => {
  it("renders a group of pressed-state buttons from defaultValue (single)", () => {
    const html = renderToStaticMarkup(
      <ToggleGroup aria-label="View" items={GROUP_ITEMS} defaultValue="log" />
    );
    expect(html).toContain('role="group"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
  });

  it("supports multiple defaults", () => {
    const html = renderToStaticMarkup(
      <ToggleGroup
        aria-label="Layers"
        type="multiple"
        items={GROUP_ITEMS}
        defaultValue={["map", "party"]}
      />
    );
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  });
});
