import { NATIVE_NO_STORE } from "@/server/native/request-guard";

export const dynamic = "force-dynamic";

// Direct `next dev` and standalone Next bypass the trusted custom wrapper.
// They must never gain native authority by inheriting a cookie or environment.
function unavailable(): Response {
  return Response.json({ error: "native_unavailable" }, { status: 503, headers: NATIVE_NO_STORE });
}

export {
  unavailable as GET,
  unavailable as HEAD,
  unavailable as POST,
  unavailable as PUT,
  unavailable as PATCH,
  unavailable as DELETE,
  unavailable as OPTIONS,
};
