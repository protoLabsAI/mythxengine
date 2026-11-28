"use client";

/**
 * Modal-flavored upsell for click-intercept gates.
 *
 * Used when the gated affordance lives in a tight UI spot where the
 * inline UpsellTile would be visually awkward (AppBar buttons, menu
 * items). Pattern:
 *
 *   const { isPaid } = useLicense() ...;
 *   const [upsell, setUpsell] = useState(false);
 *
 *   <PixelButton onClick={() => isPaid ? doThing() : setUpsell(true)}>
 *     Generate
 *   </PixelButton>
 *   <UpsellModal gate="generate_new_world"
 *                open={upsell}
 *                onClose={() => setUpsell(false)} />
 *
 * Internally renders the same `UpsellTile` so copy + behavior stay
 * consistent across surfaces.
 */

import { Dialog } from "@mythxengine/glyphkit";
import { UpsellTile, type GateId } from "./UpsellTile";

export interface UpsellModalProps {
  open: boolean;
  onClose: () => void;
  gate: GateId;
  /** Optional override for the title (rare). */
  title?: string;
  /** Optional override for the body (rare). */
  body?: string;
}

export function UpsellModal({ open, onClose, gate, title, body }: UpsellModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-label={title ?? "Upgrade required"}
      motion="scale"
      size="md"
      variant="primary"
    >
      {/* The Dialog surface draws the frame, so the tile drops its own
          border to avoid a doubled edge. */}
      <UpsellTile gate={gate} title={title} body={body} className="border-0" />
    </Dialog>
  );
}

export default UpsellModal;
