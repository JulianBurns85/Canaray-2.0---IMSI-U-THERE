import { collectSnapshots, phoneStatus } from "../../../../collector/collect";

function crossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}

export async function GET(request: Request) {
  if (crossSite(request)) {
    return Response.json({ ok: false, reason: "Cross-site collect requests are refused." }, { status: 403 });
  }

  const url = new URL(request.url);
  if (url.searchParams.get("status") === "1") {
    const status = await phoneStatus();
    return Response.json(status, { status: status.ok ? 200 : 503 });
  }

  const result = await collectSnapshots({ count: 1 });
  if (!result.ok) {
    return Response.json(result, { status: 503 });
  }
  return Response.json({
    ok: true,
    collector: "canary-readonly",
    source: "phone",
    device: result.device,
    snapshots: result.snapshots,
  });
}
