import { requireUser, errorResponse } from "@/lib/server/auth";
import { syncStorageDocuments } from "@/lib/server/nfd-processor";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const context = await requireUser();
    const result = await syncStorageDocuments({ actorId: context.userId });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error);
  }
}
