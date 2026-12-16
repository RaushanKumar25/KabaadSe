import { NextResponse } from "next/server";
import { prisma, withDbTimeout } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  const timestamp = new Date().toISOString();
  const uptime = Math.round(process.uptime() * 100) / 100;

  try {
    await withDbTimeout(prisma.$queryRaw`SELECT 1`, 5000);

    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        timestamp,
        uptime,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Database health check failed";
    console.error("GET /api/health error:", message);

    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
        timestamp,
        uptime,
        error: message,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  }
}
