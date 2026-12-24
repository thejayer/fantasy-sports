import { NextResponse } from "next/server";

/** PWA manifest. Served here (not `app/manifest.ts`) so Next does not
 *  auto-inject `<link rel="manifest">` without `crossorigin="use-credentials"`.
 *  The layout adds that link; middleware still requires a session. */
export function GET() {
  return NextResponse.json(
    {
      name: "Strictly Jayers",
      short_name: "Jayers",
      description: "Fantasy leagues and member hub for Strictly Jayers.",
      start_url: "/",
      display: "standalone",
      background_color: "#07080b",
      theme_color: "#ec3013",
      lang: "en",
    },
    {
      headers: {
        "content-type": "application/manifest+json; charset=utf-8",
      },
    },
  );
}
