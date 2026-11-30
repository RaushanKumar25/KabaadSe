import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbTimeout } from "@/lib/prisma";
import { ADMIN_SESSION_COOKIE, verifyAdminSessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const params = await context.params;
    const { id } = params;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { success: false, error: "Valid pickup ID is required." },
        { status: 400 }
      );
    }

    // 1. Verify Admin Authentication strictly
    const adminCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const adminSession = await verifyAdminSessionToken(adminCookie);

    if (!adminSession.valid) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Admin session required." },
        { status: 401 }
      );
    }

    // 2. Parse request body
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body." },
        { status: 400 }
      );
    }

    const {
      status,
      collectorName,
      actualWeightKg,
      totalPayoutInr,
      finalPayoutInr,
      finalBreakdown,
      upiId,
      payoutRef,
      payoutStatus,
      scheduledDate,
      timeSlot,
    } = body || {};

    // 3. Prepare update payload
    const updateData: Record<string, any> = {};

    if (status !== undefined) {
      const normalizedStatus = String(status).toUpperCase();
      const validStatuses = [
        "PENDING",
        "ASSIGNED",
        "OUT_FOR_PICKUP",
        "COMPLETED",
        "CANCELLED",
      ];
      if (!validStatuses.includes(normalizedStatus)) {
        return NextResponse.json(
          {
            success: false,
            error: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
          },
          { status: 400 }
        );
      }
      updateData.status = normalizedStatus;
    }

    if (collectorName !== undefined) {
      updateData.collectorName = collectorName ? String(collectorName).trim() : null;
    }

    if (actualWeightKg !== undefined) {
      const weight = Number(actualWeightKg);
      updateData.actualWeightKg = isNaN(weight) ? null : weight;
    }

    const resolvedPayout = totalPayoutInr !== undefined ? totalPayoutInr : finalPayoutInr;
    if (resolvedPayout !== undefined) {
      const payout = Number(resolvedPayout);
      updateData.totalPayoutInr = isNaN(payout) ? null : payout;
      updateData.finalPayoutInr = isNaN(payout) ? null : payout;
    }

    if (finalBreakdown !== undefined) {
      updateData.finalBreakdown = finalBreakdown;
    }

    if (upiId !== undefined) {
      updateData.upiId = upiId ? String(upiId).trim() : null;
    }

    if (payoutRef !== undefined) {
      updateData.payoutRef = payoutRef ? String(payoutRef).trim() : null;
    }

    if (payoutStatus !== undefined) {
      updateData.payoutStatus = String(payoutStatus).toUpperCase();
    }

    if (scheduledDate !== undefined) {
      const date = new Date(scheduledDate);
      if (!isNaN(date.getTime())) {
        updateData.scheduledDate = date;
        updateData.pickupDate = date;
      }
    }

    if (timeSlot !== undefined) {
      updateData.timeSlot = String(timeSlot).trim();
    }

    // 4. Update in PostgreSQL
    const updatedPickup = await withDbTimeout(
      prisma.pickupRequest.update({
        where: { id },
        data: updateData,
      }),
      15000
    );

    return NextResponse.json({
      success: true,
      pickup: updatedPickup,
      message: `Pickup ${id} successfully updated.`,
    });
  } catch (error: any) {
    console.error("PATCH /api/admin/pickups/[id] error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to update pickup booking.",
      },
      { status: 500 }
    );
  }
}
