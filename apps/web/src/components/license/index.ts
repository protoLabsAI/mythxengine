/**
 * Barrel for the license-side UI surface.
 *
 * Consumers import from `@/components/license` so the gate sites
 * read uniformly:
 *
 *   import { UpsellTile, LicenseActivationModal } from "@/components/license";
 */

export {
  LicenseActivationModal,
  type LicenseActivationModalProps,
  type ActivatedInfo,
} from "./LicenseActivationModal";

export { UpsellTile, type UpsellTileProps, type GateId } from "./UpsellTile";

export { UpsellModal, type UpsellModalProps } from "./UpsellModal";

export { LicenseDeepLinkActivationHost } from "./LicenseDeepLinkActivationHost";
export {
  LicenseDeepLinkProvider,
  LICENSE_DEEP_LINK_EVENT,
  parseActivationDeepLink,
  type LicenseDeepLinkEvent,
  type LicenseDeepLinkEventDetail,
} from "./LicenseDeepLinkProvider";
