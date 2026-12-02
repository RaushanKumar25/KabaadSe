import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbTimeout } from "@/lib/prisma";
import { verifyCustomerSessionToken, CUSTOMER_SESSION_COOKIE } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const sessionCookie = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const session = await verifyCustomerSessionToken(sessionCookie);

    if (!session.valid || !session.customer?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Please log in." },
        { status: 401 }
      );
    }

    const customerId = session.customer.id;
    const customerPhone = session.customer.phone;

    // Fetch all pickups belonging to this customer
    const pickups = await withDbTimeout(
      prisma.pickupRequest.findMany({
        where: {
          OR: [
            { customerId },
            { userId: customerId },
            ...(customerPhone ? [{ customerPhone }] : []),
          ],
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
      15000
    );

    // Format pickup date strings and numeric fields for clean UI display
    const formattedPickups = pickups.map((p) => ({
      id: p.id,
      customerId: p.customerId || p.userId,
      userId: p.userId || p.customerId,
      customerName: p.customerName,
      customerPhone: p.customerPhone,
      city: p.city,
      locality: p.locality,
      address: p.address,
      pincode: p.pincode,
      scheduledDate: (p.scheduledDate || p.pickupDate).toISOString(),
      pickupDate: (p.scheduledDate || p.pickupDate).toISOString().split("T")[0],
      timeSlot: p.timeSlot || "10:00 AM - 01:00 PM",
      estimatedWeightKg: p.estimatedWeightKg,
      estimatedLoad: p.estimatedLoad,
      scrapTypes: p.scrapTypes,
      items: p.items,
      status: (p.status || "PENDING").toUpperCase(),
      collectorName: p.collectorName,
      actualWeightKg: p.actualWeightKg,
      totalPayoutInr: p.totalPayoutInr || p.finalPayoutInr,
      finalPayoutInr: p.finalPayoutInr || p.totalPayoutInr,
      finalBreakdown: p.finalBreakdown,
      upiId: p.upiId,
      payoutRef: p.payoutRef,
      payoutStatus: p.payoutStatus,
      cancellationReason: p.cancellationReason || null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

    return NextResponse.json(
      {
        success: true,
        count: formattedPickups.length,
        pickups: formattedPickups,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  } catch (error: any) {
    console.error("GET /api/customer/pickups error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to load customer bookings.",
      },
      { status: 500 }
    );
  }
}
