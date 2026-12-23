import {
  handleAccessRequest,
  methodNotAllowedResponse,
} from "@/lib/access-request-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleAccessRequest(request);
}

export function GET(): Response {
  return methodNotAllowedResponse();
}
