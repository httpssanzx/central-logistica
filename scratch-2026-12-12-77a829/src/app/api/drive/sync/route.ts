import { requireUser, errorResponse } from "@/lib/server/auth";
import { syncDriveDocuments } from "@/lib/server/nfd-processor";

export async function POST() {
  try {
    const context = await requireUser();
    const result = await syncDriveDocuments({ actorId: context.userId });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
