import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({ status: "ok", service: "hyalotech-web", api: "v1" });
}
