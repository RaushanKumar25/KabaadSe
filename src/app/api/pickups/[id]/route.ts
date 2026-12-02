import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbTimeout } from "@/lib/prisma";
import { deletePickup } from "@/lib/pickupStore";
import {
  ADMIN_SESSION_COOKIE,
  verifyAdminSessionToken,
  CUSTOMER_SESSION_COOKIE,
  verifyCustomerSessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function DELETE(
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

    // Verify authentication
    const adminCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const adminSession = await verifyAdminSessionToken(adminCookie);

    const customerCookie = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const customerSession = await verifyCustomerSessionToken(customerCookie);

    if (!adminSession.valid && !customerSession.valid) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    // If customer, verify ownership and pending status
    if (!adminSession.valid && customerSession.valid && customerSession.customer) {
      const existing = await withDbTimeout(
        prisma.pickupRequest.findUnique({
          where: { id },
        })
      );

      if (
        !existing ||
        (existing.customerId !== customerSession.customer.id &&
          existing.userId !== customerSession.customer.id &&
          existing.customerPhone !== customerSession.customer.phone)
      ) {
        return NextResponse.json(
          { success: false, error: "You are not authorized to delete this pickup." },
          { status: 403 }
        );
      }

      if (existing.status !== "PENDING" && existing.status !== "CANCELLED") {
        return NextResponse.json(
          {
            success: false,
            error: "Only pending or cancelled pickups can be deleted by customers.",
          },
          { status: 400 }
        );
      }
    }

    // 1. Delete from PostgreSQL
    let dbSuccess = false;
    try {
      await withDbTimeout(
        prisma.pickupRequest.delete({
          where: { id },
        }),
        15000
      );
      dbSuccess = true;
    } catch (dbErr: any) {
      console.warn(`Prisma delete for ID ${id}: ${dbErr?.message}`);
    }

    // 2. Local fallback cleanup
    await deletePickup(id);

    return NextResponse.json({
      success: true,
      id,
      deletedFromDb: dbSuccess,
      message: "Pickup request deleted successfully.",
    });
  } catch (error: any) {
    console.error("DELETE /api/pickups/[id] error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to delete pickup request.",
      },
      { status: 500 }
    );
  }
}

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

    // Check sessions
    const adminCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const adminSession = await verifyAdminSessionToken(adminCookie);

    const customerCookie = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const customerSession = await verifyCustomerSessionToken(customerCookie);

    if (!adminSession.valid && !customerSession.valid) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Please log in to modify this booking." },
        { status: 401 }
      );
    }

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
      action,
      status,
      pickupDate,
      scheduledDate,
      timeSlot,
      cancellationReason,
      collectorName,
      actualWeightKg,
      totalPayoutInr,
      finalPayoutInr,
      finalBreakdown,
      upiId,
      payoutRef,
      payoutStatus,
    } = body || {};

    // Retrieve existing record to check ownership & state machine rules
    const existingPickup = await withDbTimeout(
      prisma.pickupRequest.findUnique({
        where: { id },
      }),
      15000
    );

    if (!existingPickup) {
      return NextResponse.json(
        { success: false, error: "Pickup booking not found." },
        { status: 404 }
      );
    }

    const existingStatus = (existingPickup.status || "PENDING").toUpperCase();
    const updateData: Record<string, any> = {};

    // Customer-specific security, ownership, and state-machine enforcement
    const isCustomer = !adminSession.valid && customerSession.valid;
    if (isCustomer) {
      const cust = customerSession.customer!;
      const ownsByUser = Boolean(existingPickup.userId && existingPickup.userId === cust.id);
      const ownsByCustomer = Boolean(
        existingPickup.customerId && existingPickup.customerId === cust.id
      );
      const ownsByPhone = Boolean(
        cust.phone && existingPickup.customerPhone === cust.phone
      );

      if (!ownsByUser && !ownsByCustomer && !ownsByPhone) {
        return NextResponse.json(
          { success: false, error: "Forbidden: You are not authorized to modify this booking." },
          { status: 403 }
        );
      }

      // Enforce state machine: customer may only reschedule or cancel PENDING / ASSIGNED pickups
      if (!["PENDING", "ASSIGNED"].includes(existingStatus)) {
        return NextResponse.json(
          {
            success: false,
            error: `Cannot modify a pickup with status ${existingStatus}. Only PENDING or ASSIGNED pickups can be rescheduled or cancelled.`,
          },
          { status: 400 }
        );
      }

      const normalizedAction = typeof action === "string" ? action.trim().toUpperCase() : "";

      if (
        normalizedAction === "RESCHEDULE" ||
        (!normalizedAction && (pickupDate || scheduledDate) && !status)
      ) {
        const targetDate = scheduledDate || pickupDate;
        if (!targetDate) {
          return NextResponse.json(
            { success: false, error: "A valid new pickup date is required to reschedule." },
            { status: 400 }
          );
        }

        const parsedDate = new Date(targetDate);
        if (isNaN(parsedDate.getTime())) {
          return NextResponse.json(
            { success: false, error: "Invalid pickup date format." },
            { status: 400 }
          );
        }

        if (!timeSlot || typeof timeSlot !== "string" || !timeSlot.trim()) {
          return NextResponse.json(
            { success: false, error: "Please select a valid pickup time slot." },
            { status: 400 }
          );
        }

        updateData.pickupDate = parsedDate;
        updateData.scheduledDate = parsedDate;
        updateData.timeSlot = timeSlot.trim();

        // Reset ASSIGNED pickups back to PENDING so dispatchers re-confirm collector assignment
        if (existingStatus === "ASSIGNED") {
          updateData.status = "PENDING";
          updateData.collectorName = null;
        }
      } else if (
        normalizedAction === "CANCEL" ||
        (!normalizedAction && typeof status === "string" && status.toUpperCase() === "CANCELLED")
      ) {
        updateData.status = "CANCELLED";
        if (typeof cancellationReason === "string" && cancellationReason.trim()) {
          updateData.cancellationReason = cancellationReason.trim().slice(0, 300);
        }
      } else if (status && String(status).toUpperCase() !== "CANCELLED") {
        return NextResponse.json(
          {
            success: false,
            error: "Customers may only reschedule or cancel a booking. Other status updates are reserved for dispatchers.",
          },
          { status: 403 }
        );
      } else {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid action. Supported actions are RESCHEDULE and CANCEL.",
          },
          { status: 400 }
        );
      }
    } else {
      // Admin / Dispatcher updates
      if (status !== undefined) {
        updateData.status = String(status).toUpperCase();
      }

      const targetDate = scheduledDate || pickupDate;
      if (targetDate) {
        const parsedDate = new Date(targetDate);
        if (!isNaN(parsedDate.getTime())) {
          updateData.scheduledDate = parsedDate;
          updateData.pickupDate = parsedDate;
        }
      }

      if (timeSlot !== undefined) {
        updateData.timeSlot = String(timeSlot).trim();
      }

      if (cancellationReason !== undefined) {
        updateData.cancellationReason = cancellationReason
          ? String(cancellationReason).trim()
          : null;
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
    }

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
    console.error("PATCH /api/pickups/[id] error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to update pickup booking.",
      },
      { status: 500 }
    );
  }
}
