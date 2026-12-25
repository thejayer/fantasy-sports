import { emailOnAllowlist } from "@/lib/auth-gate";
import {
  extractIngestToken,
  hashIngestToken,
  ingestTokenMatches,
} from "@/lib/ingest-token";
import type { VibeActor } from "@/lib/session";
import { lookupEmailByTokenHash, readVibeDocument } from "@/lib/vibe-store";

export async function actorForIngestRequest(
  request: Request,
): Promise<VibeActor | null> {
  const token = extractIngestToken(request);
  if (!token) return null;
  const email = await lookupEmailByTokenHash(hashIngestToken(token));
  if (!email) return null;
  if (process.env.AUTH_DEV_BYPASS !== "1" && !(await emailOnAllowlist(email))) {
    return null;
  }
  const doc = await readVibeDocument(email);
  if (!doc || !ingestTokenMatches(token, doc.ingest.token_hash)) {
    return null;
  }
  return {
    email,
    name: doc.display_name,
    image: doc.image_url,
    source: "session",
  };
}
