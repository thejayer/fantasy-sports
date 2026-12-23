import { serveContentImage } from "@/lib/content-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ file: string }> };

export async function GET(_request: Request, { params }: Params) {
  const { file } = await params;
  return serveContentImage("people", file);
}

export async function HEAD(request: Request, ctx: Params) {
  const res = await GET(request, ctx);
  return new Response(null, { status: res.status, headers: res.headers });
}
