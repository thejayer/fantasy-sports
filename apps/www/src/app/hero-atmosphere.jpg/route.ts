import { HERO_ATMOSPHERE_FILE, serveContentImage } from "@/lib/content-images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return serveContentImage("hero", HERO_ATMOSPHERE_FILE);
}

export async function HEAD() {
  const res = await GET();
  return new Response(null, { status: res.status, headers: res.headers });
}
