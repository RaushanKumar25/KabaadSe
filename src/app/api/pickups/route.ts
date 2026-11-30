import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbTimeout } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE,
  verifyAdminSessionToken,
  CUSTOMER_SESSION_COOKIE,
  verifyCustomerSessionToken,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const adminCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const adminSession = await verifyAdminSessionToken(adminCookie);

    const customerCookie = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
    const customerSession = await verifyCustomerSessionToken(customerCookie);

    // 1. Admin requester -> Return ALL pickups with summary metrics
    if (adminSession.valid) {
      const allPickups = await withDbTimeout(
        prisma.pickupRequest.findMany({
          orderBy: { createdAt: "desc" },
        }),
        15000
      );

      const total = allPickups.length;
      const pending = allPickups.filter((p) => (p.status || "").toUpperCase() === "PENDING").length;
      const assigned = allPickups.filter((p) => (p.status || "").toUpperCase() === "ASSIGNED").length;
      const outForPickup = allPickups.filter(
        (p) => ["OUT_FOR_PICKUP", "CONFIRMED"].includes((p.status || "").toUpperCase())
      ).length;
      const completed = allPickups.filter((p) => (p.status || "").toUpperCase() === "COMPLETED").length;
      const cancelled = allPickups.filter((p) => (p.status || "").toUpperCase() === "CANCELLED").length;

      return NextResponse.json(
        {
          success: true,
          count: total,
          summary: {
            total,
            pending,
            assigned,
            outForPickup,
            completed,
            cancelled,
            confirmed: outForPickup,
          },
          pickups: allPickups,
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" },
        }
      );
    }

    // 2. Customer requester -> Return only logged-in customer's pickups
    if (customerSession.valid && customerSession.customer?.id) {
      const customerId = customerSession.customer.id;
      const customerPhone = customerSession.customer.phone;

      const customerPickups = await withDbTimeout(
        prisma.pickupRequest.findMany({
          where: {
            OR: [
              { customerId },
              { userId: customerId },
              ...(customerPhone ? [{ customerPhone }] : []),
            ],
          },
          orderBy: { createdAt: "desc" },
        }),
        15000
      );

      return NextResponse.json(
        {
          success: true,
          count: customerPickups.length,
          pickups: customerPickups,
        },
        {
          status: 200,
          headers: { "Cache-Control": "no-store, max-age=0, must-revalidate" },
        }
      );
    }

    // 3. Unauthenticated requester
    return NextResponse.json(
      { success: false, error: "Unauthorized. Please log in to view pickups." },
      { status: 401 }
    );
  } catch (error: any) {
    console.error("GET /api/pickups error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to retrieve pickups." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const {
      customerName,
      customerPhone,
      city = "Patna",
      locality = "",
      address,
      pincode = "800001",
      scheduledDate,
      pickupDate,
      timeSlot = "10:00 AM - 01:00 PM",
      estimatedWeightKg,
      estimatedLoad,
      scrapTypes,
      items,
      upiId,
    } = body || {};

    // Determine customer association
    let attachedCustomerId: string | null = null;
    try {
      const customerCookie = request.cookies.get(CUSTOMER_SESSION_COOKIE)?.value;
      const customerSession = await verifyCustomerSessionToken(customerCookie);
      if (customerSession.valid && customerSession.customer?.id) {
        attachedCustomerId = customerSession.customer.id;
      }
    } catch {
      // Guest fallback
    }

    if (!attachedCustomerId && body.customerId) {
      attachedCustomerId = String(body.customerId).trim() || null;
    }

    // Validation
    const cleanName = (customerName || "").trim();
    if (cleanName.length < 2) {
      return NextResponse.json(
        { success: false, error: "Customer name must be at least 2 characters." },
        { status: 400 }
      );
    }

    let cleanPhone = String(customerPhone || "").replace(/[\s\-\(\)\+]/g, "");
    if (cleanPhone.startsWith("91") && cleanPhone.length === 12) {
      cleanPhone = cleanPhone.slice(2);
    }
    cleanPhone = cleanPhone.replace(/^0+/, "");
    if (!/^\d{10}$/.test(cleanPhone)) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid 10-digit mobile number." },
        { status: 400 }
      );
    }

    const cleanAddress = (address || "").trim();
    if (cleanAddress.length < 4) {
      return NextResponse.json(
        { success: false, error: "Please provide a complete pickup address." },
        { status: 400 }
      );
    }

    const targetDate = scheduledDate || pickupDate;
    const parsedDate = targetDate ? new Date(targetDate) : new Date();
    if (isNaN(parsedDate.getTime())) {
      return NextResponse.json(
        { success: false, error: "Please select a valid scheduled pickup date." },
        { status: 400 }
      );
    }

    // Weight & items normalization
    const numericWeight =
      typeof estimatedWeightKg === "number" && !isNaN(estimatedWeightKg)
        ? estimatedWeightKg
        : parseFloat(String(estimatedWeightKg || "15")) || 15.0;

    const resolvedLoad = estimatedLoad
      ? String(estimatedLoad).trim()
      : `${numericWeight} kg`;

    let resolvedScrapTypes = "Mixed Scrap";
    if (Array.isArray(scrapTypes) && scrapTypes.length > 0) {
      resolvedScrapTypes = scrapTypes.join(", ");
    } else if (typeof scrapTypes === "string" && scrapTypes.trim()) {
      resolvedScrapTypes = scrapTypes.trim();
    } else if (Array.isArray(items) && items.length > 0) {
      resolvedScrapTypes = items.map((i: any) => i.category || i.name).filter(Boolean).join(", ");
    }

    const newId = crypto.randomUUID();

    const createdPickup = await withDbTimeout(
      prisma.pickupRequest.create({
        data: {
          id: newId,
          customerId: attachedCustomerId,
          userId: attachedCustomerId,
          customerName: cleanName,
          customerPhone: cleanPhone,
          city: String(city).trim() || "Patna",
          locality: String(locality).trim() || "",
          address: cleanAddress,
          pincode: String(pincode).trim() || "800001",
          scheduledDate: parsedDate,
          pickupDate: parsedDate,
          timeSlot: String(timeSlot).trim() || "10:00 AM - 01:00 PM",
          estimatedWeightKg: numericWeight,
          estimatedLoad: resolvedLoad,
          scrapTypes: resolvedScrapTypes,
          items: items || null,
          upiId: upiId ? String(upiId).trim() : null,
          status: "PENDING",
        },
      }),
      15000
    );

    return NextResponse.json(
      {
        success: true,
        bookingId: createdPickup.id,
        pickup: createdPickup,
        message: "Doorstep pickup scheduled successfully!",
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST /api/pickups error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to create pickup request.",
      },
      { status: 500 }
    );
  }
}
