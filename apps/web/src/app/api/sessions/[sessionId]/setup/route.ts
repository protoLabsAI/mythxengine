import { cancelSetupResponse } from "@/server/sessions/setup";

/** Cancel only this owner's unfinished setup, including a not-yet-arrived create. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  return cancelSetupResponse(request, (await params).sessionId);
}
