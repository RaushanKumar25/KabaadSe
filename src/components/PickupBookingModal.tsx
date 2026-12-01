"use client";

import React, { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import {
  X,
  Loader2,
  Check,
  Truck,
  Calendar,
  Phone,
  User,
  ShieldCheck,
  Sparkles,
  CreditCard,
} from "lucide-react";

export interface ScrapCategoryOption {
  id: string;
  label: string;
  baseRate: number;
  icon: string;
  examples: string;
}

export const SCRAP_CATEGORY_OPTIONS: ScrapCategoryOption[] = [
  { id: "paper", label: "Paper", baseRate: 14, icon: "📰", examples: "Newspaper, Books, Cartons" },
  { id: "plastic", label: "Plastic", baseRate: 12, icon: "🧴", examples: "Bottles, Containers, Hard Plastic" },
  { id: "metal", label: "Metal", baseRate: 32, icon: "🔩", examples: "Iron, Tin, Steel, Utensils" },
  { id: "ewaste", label: "E-Waste", baseRate: 45, icon: "💻", examples: "Phones, CPUs, PCBs, Wires" },
  { id: "copper", label: "Copper & Brass", baseRate: 450, icon: "⚡", examples: "Pure Copper Wires, Motors, Brass" },
  { id: "other", label: "Other Scrap", baseRate: 10, icon: "📦", examples: "Glass, Tyres, Mixed Scrap" },
];

export const TIME_SLOTS = [
  "10:00 AM - 01:00 PM (Morning)",
  "02:00 PM - 05:00 PM (Afternoon)",
  "05:00 PM - 08:00 PM (Evening)",
];

interface PickupBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCity?: string;
  defaultLocality?: string;
  defaultAddress?: string;
  defaultPincode?: string;
  defaultUpiId?: string;
  defaultName?: string;
  defaultPhone?: string;
  defaultPickupDate?: string;
  defaultCategory?: string;
  onSuccess?: (pickup: any) => void;
}

export default function PickupBookingModal({
  isOpen,
  onClose,
  defaultCity = "Patna",
  defaultLocality = "",
  defaultAddress = "",
  defaultPincode = "",
  defaultUpiId = "",
  defaultName = "",
  defaultPhone = "",
  defaultPickupDate = "",
  defaultCategory = "",
  onSuccess,
}: PickupBookingModalProps) {
  const [customerName, setCustomerName] = useState(defaultName);
  const [customerPhone, setCustomerPhone] = useState(defaultPhone);
  const [city, setCity] = useState(defaultCity);
  const [locality, setLocality] = useState(defaultLocality);
  const [address, setAddress] = useState(defaultAddress);
  const [pincode, setPincode] = useState(defaultPincode || "800001");
  const [pickupDate, setPickupDate] = useState(defaultPickupDate);
  const [timeSlot, setTimeSlot] = useState(TIME_SLOTS[0]);
  const [upiId, setUpiId] = useState(defaultUpiId);

  // Category selections with rates
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(["paper"]);
  // Estimated weight slider (5kg to 150kg)
  const [estimatedWeightKg, setEstimatedWeightKg] = useState<number>(20);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<any | null>(null);
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(null);
  const [hasSavedDbAddress, setHasSavedDbAddress] = useState<boolean>(false);

  // Pre-fill & sync saved customer profile (Doorstep Address, Pincode, UPI ID) whenever modal opens
  useEffect(() => {
    let isCancelled = false;

    if (!isOpen) return () => {
      isCancelled = true;
    };

    const lsAddress =
      typeof window !== "undefined" ? localStorage.getItem("kabaadse_customer_address") || "" : "";
    const lsPincode =
      typeof window !== "undefined" ? localStorage.getItem("kabaadse_customer_pincode") || "" : "";
    const lsUpi =
      typeof window !== "undefined" ? localStorage.getItem("kabaadse_customer_upi") || "" : "";

    const initialAddress = defaultAddress || lsAddress;
    const extractedPinFromAddr = initialAddress.match(/\b[1-9]\d{5}\b/)?.[0] || "";
    const initialPincode = defaultPincode || lsPincode || extractedPinFromAddr || "800001";
    const initialUpi = defaultUpiId || lsUpi;

    if (defaultName) setCustomerName(defaultName);
    if (defaultPhone) setCustomerPhone(defaultPhone);
    if (defaultCity) setCity(defaultCity);
    if (defaultLocality) setLocality(defaultLocality);
    if (initialAddress) setAddress(initialAddress);
    setPincode(initialPincode);
    if (initialUpi) setUpiId(initialUpi);
    if (defaultPickupDate) setPickupDate(defaultPickupDate);

    if (defaultCategory) {
      const matched = SCRAP_CATEGORY_OPTIONS.find(
        (c) =>
          c.id.toLowerCase().includes(defaultCategory.toLowerCase()) ||
          c.label.toLowerCase().includes(defaultCategory.toLowerCase())
      );
      if (matched) {
        setSelectedCategoryIds([matched.id]);
      }
    }

    async function loadCustomerProfile() {
      try {
        const res = await fetch("/api/customer/me", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && data.customer && !isCancelled) {
          setActiveCustomerId(data.customer.id);
          setHasSavedDbAddress(Boolean(data.customer.defaultAddress));
          if (!defaultName && data.customer.name) {
            setCustomerName((prev) => prev || data.customer.name || "");
          }
          if (!defaultPhone && data.customer.phone) {
            setCustomerPhone((prev) => prev || data.customer.phone || "");
          }
          if (!initialAddress && data.customer.defaultAddress) {
            setAddress(data.customer.defaultAddress);
            if (!defaultPincode && !lsPincode) {
              const matchPin = String(data.customer.defaultAddress).match(/\b[1-9]\d{5}\b/)?.[0];
              if (matchPin) setPincode(matchPin);
            }
          }
        }
      } catch {
        // Fallback silently
      }
    }

    loadCustomerProfile();

    return () => {
      isCancelled = true;
    };
  }, [
    isOpen,
    defaultAddress,
    defaultPincode,
    defaultUpiId,
    defaultName,
    defaultPhone,
    defaultCity,
    defaultLocality,
    defaultCategory,
    defaultPickupDate,
  ]);

  // Minimum date today
  const todayString = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }, []);

  // Compute live estimated payout value
  const estimatedPayoutCalculation = useMemo(() => {
    const selectedOptions = SCRAP_CATEGORY_OPTIONS.filter((c) =>
      selectedCategoryIds.includes(c.id)
    );
    if (selectedOptions.length === 0) {
      return { total: Math.round(estimatedWeightKg * 14), avgRate: 14 };
    }
    const sumRate = selectedOptions.reduce((acc, c) => acc + c.baseRate, 0);
    const avgRate = Math.round(sumRate / selectedOptions.length);
    const total = Math.round(estimatedWeightKg * avgRate);
    return { total, avgRate, selectedOptions };
  }, [selectedCategoryIds, estimatedWeightKg]);

  const toggleCategory = (categoryId: string) => {
    setSelectedCategoryIds((prev) => {
      if (prev.includes(categoryId)) {
        if (prev.length === 1) return prev; // keep at least 1 category selected
        return prev.filter((id) => id !== categoryId);
      } else {
        return [...prev, categoryId];
      }
    });
  };

  const handleDismiss = () => {
    onClose();
    if (confirmedBooking) {
      setTimeout(() => {
        setConfirmedBooking(null);
        setErrorMessage(null);
      }, 200);
    } else {
      setErrorMessage(null);
    }
  };

  // Lock body scroll and handle ESC key
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleDismiss();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/\D/g, "").slice(0, 10);
    setCustomerPhone(rawValue);
  };

  const handlePincodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/\D/g, "").slice(0, 6);
    setPincode(rawValue);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (customerName.trim().length < 2) {
      setErrorMessage("Full name must be at least 2 characters.");
      return;
    }

    if (customerPhone.trim().length !== 10) {
      setErrorMessage("Contact number must be exactly 10 digits.");
      return;
    }

    if (address.trim().length < 4) {
      setErrorMessage("Please enter your complete address and landmark.");
      return;
    }

    if (!pickupDate) {
      setErrorMessage("Please choose a preferred pickup date.");
      return;
    }

    if (selectedCategoryIds.length === 0) {
      setErrorMessage("Please select at least one scrap category.");
      return;
    }

    setIsSubmitting(true);

    try {
      const selectedCategories = SCRAP_CATEGORY_OPTIONS.filter((c) =>
        selectedCategoryIds.includes(c.id)
      );

      const itemsPayload = selectedCategories.map((c) => ({
        category: c.label,
        rate: c.baseRate,
        estimatedWeight: Math.round(estimatedWeightKg / selectedCategories.length),
      }));

      const payload = {
        customerId: activeCustomerId || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        city: city.trim() || "Patna",
        locality: locality.trim() || "",
        address: address.trim(),
        pincode: pincode.trim() || "800001",
        scheduledDate: pickupDate,
        pickupDate: pickupDate,
        timeSlot: timeSlot,
        estimatedWeightKg: Number(estimatedWeightKg),
        estimatedLoad: `${estimatedWeightKg} kg`,
        scrapTypes: selectedCategories.map((c) => c.label).join(", "),
        items: itemsPayload,
        upiId: upiId.trim() || null,
      };

      const response = await fetch("/api/pickups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to schedule doorstep pickup. Please try again.");
      }

      // Persist saved address, pincode & UPI ID for future bookings
      if (typeof window !== "undefined") {
        if (upiId.trim()) {
          localStorage.setItem("kabaadse_customer_upi", upiId.trim());
        }
        if (pincode.trim()) {
          localStorage.setItem("kabaadse_customer_pincode", pincode.trim());
        }
        if (address.trim()) {
          localStorage.setItem("kabaadse_customer_address", address.trim());
        }
      }

      // If logged in and customer didn't have a saved defaultAddress yet, persist it
      if (activeCustomerId && !hasSavedDbAddress && address.trim()) {
        try {
          await fetch("/api/customer/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ defaultAddress: address.trim() }),
          });
        } catch {
          // Best-effort profile save
        }
      }

      setConfirmedBooking(data.pickup || { id: data.bookingId, ...payload });
      if (onSuccess) {
        onSuccess(data.pickup);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to schedule pickup. Please check your connection.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const formattedRefId = confirmedBooking?.id
    ? `#KB-${confirmedBooking.id.slice(-6).toUpperCase()}`
    : "";

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleDismiss();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-slate-950/60 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-4xl max-h-[92vh] rounded-2xl sm:rounded-3xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 shadow-2xl my-auto overflow-hidden transition-all flex flex-col md:flex-row"
      >
        {/* Floating Close Button */}
        <button
          type="button"
          onClick={handleDismiss}
          className="absolute top-4 right-4 z-30 p-2 rounded-full text-slate-700 dark:text-zinc-200 hover:text-slate-950 dark:hover:text-white bg-white/90 dark:bg-zinc-800/90 border border-slate-200 dark:border-white/10 transition cursor-pointer shadow-md backdrop-blur-xs"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
        </button>

        {confirmedBooking ? (
          /* Confirmation Receipt Card */
          <div className="w-full p-6 sm:p-8 lg:p-10 space-y-6 overflow-y-auto max-h-[90vh] bg-white dark:bg-zinc-900">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-white/10 pb-5">
              <div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  Pickup Registered & Confirmed
                </span>
                <h3 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-2 tracking-tight">
                  Doorstep Pickup Scheduled!
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
                  Our certified collector will arrive with an ISO digital scale at your doorstep.
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-zinc-800/80 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 sm:text-right">
                <span className="block text-[11px] font-medium text-slate-400 dark:text-zinc-400 uppercase tracking-wider">
                  Booking Reference
                </span>
                <span className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {formattedRefId}
                </span>
              </div>
            </div>

            {/* Itemized Confirmation Grid */}
            <div className="bg-slate-50 dark:bg-zinc-800/50 border border-slate-200 dark:border-white/10 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 shadow-xs">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-slate-400 text-xs block font-medium">Customer</span>
                  <span className="text-slate-900 dark:text-white font-semibold">{customerName}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 shadow-xs">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-slate-400 text-xs block font-medium">Contact</span>
                  <span className="text-slate-900 dark:text-white font-mono font-semibold">+91 {customerPhone}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 shadow-xs">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-slate-400 text-xs block font-medium">Scheduled Slot</span>
                  <span className="text-slate-900 dark:text-white font-semibold">
                    {pickupDate} • {timeSlot.split(" ")[0]} {timeSlot.split(" ")[1]}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-slate-200 dark:border-white/10 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0 shadow-xs">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-slate-400 text-xs block font-medium">Estimated Weight & Value</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                    ~{estimatedWeightKg} kg (Est. ₹{estimatedPayoutCalculation.total})
                  </span>
                </div>
              </div>

              <div className="sm:col-span-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <span className="text-slate-400 text-xs block font-medium mb-1">Pickup Address & Pincode:</span>
                <span className="text-slate-800 dark:text-zinc-200 font-medium">
                  {address}, {locality && `${locality}, `}{city} - {pincode}
                </span>
              </div>

              {upiId && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
                  <span className="text-xs text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5" />
                    Instant UPI Payout VPA:
                  </span>
                  <span className="font-mono text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {upiId}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-bold text-sm transition cursor-pointer shadow-md"
            >
              Go to Dashboard Live Tracker
            </button>
          </div>
        ) : (
          /* Main Interactive Form Layout */
          <>
            {/* LEFT COLUMN: Clean Form Area */}
            <div className="w-full md:w-[62%] lg:w-[64%] p-5 sm:p-6 lg:p-7 flex flex-col justify-between bg-white dark:bg-zinc-900 relative z-10 overflow-y-auto max-h-[90vh] md:max-h-[92vh]">
              <div>
                <div className="mb-4 pr-8">
                  <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                    Schedule Doorstep Pickup
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-zinc-400 mt-1">
                    Select scrap categories, estimate load, and get instant verified UPI payout.
                  </p>
                </div>

                {errorMessage && (
                  <div className="mb-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs leading-relaxed flex items-start gap-2">
                    <span className="font-bold">•</span>
                    <span>{errorMessage}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
                  {/* Step 1: Interactive Category Selectors */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-2">
                      1. Select Scrap Categories <span className="text-emerald-600">*</span>
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SCRAP_CATEGORY_OPTIONS.map((cat) => {
                        const isSelected = selectedCategoryIds.includes(cat.id);
                        return (
                          <button
                            type="button"
                            key={cat.id}
                            onClick={() => toggleCategory(cat.id)}
                            className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                              isSelected
                                ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 ring-1 ring-emerald-500/30"
                                : "bg-slate-50 dark:bg-zinc-800/60 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20"
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-lg">{cat.icon}</span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                                  isSelected
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-200 dark:bg-zinc-700 text-slate-700 dark:text-zinc-300"
                                }`}
                              >
                                ₹{cat.baseRate}/kg
                              </span>
                            </div>
                            <div className="mt-1.5">
                              <span
                                className={`text-xs font-bold block ${
                                  isSelected
                                    ? "text-emerald-950 dark:text-emerald-300"
                                    : "text-slate-800 dark:text-zinc-200"
                                }`}
                              >
                                {cat.label}
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-zinc-500 block truncate">
                                {cat.examples}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Step 2: Weight Slider & Live Rupee Calculator */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-emerald-600" />
                        2. Estimated Load (kg)
                      </label>
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-white dark:bg-zinc-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-white/10">
                        {estimatedWeightKg} kg
                      </span>
                    </div>

                    <input
                      type="range"
                      min={5}
                      max={150}
                      step={5}
                      value={estimatedWeightKg}
                      onChange={(e) => setEstimatedWeightKg(Number(e.target.value))}
                      className="w-full h-2 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-[#15803D]"
                    />

                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                      <span>5 kg</span>
                      <span>50 kg</span>
                      <span>100 kg</span>
                      <span>150+ kg</span>
                    </div>

                    {/* Live Rupee Calculator Badge */}
                    <div className="p-2.5 rounded-lg bg-emerald-100/70 dark:bg-emerald-950/70 border border-emerald-300/80 dark:border-emerald-800 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          Live Estimated Payout:
                        </span>
                      </div>
                      <span className="text-sm font-black font-mono text-[#15803D] dark:text-emerald-400">
                        ~₹{estimatedPayoutCalculation.total.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  {/* Step 3: Date & Slot Picker */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Pickup Date <span className="text-emerald-600">*</span>
                      </label>
                      <input
                        required
                        type="date"
                        min={todayString}
                        value={pickupDate}
                        onChange={(e) => setPickupDate(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Time Slot <span className="text-emerald-600">*</span>
                      </label>
                      <select
                        value={timeSlot}
                        onChange={(e) => setTimeSlot(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500 cursor-pointer"
                      >
                        {TIME_SLOTS.map((s) => (
                          <option key={s} value={s} className="bg-white dark:bg-zinc-800 text-slate-900 dark:text-white">
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Step 4: Name, Phone & Address */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Full Name <span className="text-emerald-600">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="e.g. Raushan Kumar"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Mobile Number <span className="text-emerald-600">*</span>
                      </label>
                      <div className="flex rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-800/60 overflow-hidden">
                        <span className="inline-flex items-center px-2.5 text-xs font-bold text-slate-600 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 border-r border-slate-200 dark:border-white/10">
                          +91
                        </span>
                        <input
                          required
                          type="tel"
                          maxLength={10}
                          placeholder="9876543210"
                          value={customerPhone}
                          onChange={handlePhoneChange}
                          className="w-full bg-transparent px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Address & Pincode */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Complete Address & Landmark <span className="text-emerald-600">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        placeholder="House / Flat No., Colony, Landmark"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
                        Pincode <span className="text-emerald-600">*</span>
                      </label>
                      <input
                        required
                        type="text"
                        maxLength={6}
                        placeholder="800001"
                        value={pincode}
                        onChange={handlePincodeChange}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>

                  {/* Optional UPI ID for Instant Payout */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300">
                        Instant UPI Payout ID <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                        Instant Direct Bank Deposit
                      </span>
                    </div>
                    <div className="relative">
                      <CreditCard className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="e.g. 7061529409@upi or username@okhdfcbank"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-zinc-800/60 border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:border-emerald-500 font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full py-3 px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white font-bold text-sm transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Registering Pickup Request...</span>
                      </>
                    ) : (
                      <>
                        <span>Confirm & Schedule Doorstep Pickup</span>
                        <Truck className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* RIGHT COLUMN: Visual HD Feature Panel */}
            <div className="hidden md:flex md:w-[38%] lg:w-[36%] bg-gradient-to-br from-emerald-900 via-emerald-950 to-black p-7 text-white flex-col justify-between relative overflow-hidden">
              <div className="space-y-4 relative z-10">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/10 border border-white/20 text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  ISO Digital Scale Guarantee
                </span>
                <h4 className="text-xl font-black leading-snug">
                  Sell Scrap from Home in 3 Easy Steps
                </h4>

                <div className="space-y-3 pt-2 text-xs text-emerald-100/90">
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/30 border border-emerald-400/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                      1
                    </span>
                    <span>Book preferred time slot and list your scrap materials.</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/30 border border-emerald-400/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                      2
                    </span>
                    <span>Collector arrives with certified electronic scale at your doorstep.</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/30 border border-emerald-400/50 flex items-center justify-center text-[10px] font-bold shrink-0">
                      3
                    </span>
                    <span>Instant payment via UPI deposit or Cash before scrap leaves your house.</span>
                  </div>
                </div>
              </div>

              {/* Truck Graphic in Right Panel */}
              <div className="relative z-10 flex flex-col items-center pt-6">
                <div className="relative w-44 h-32 flex items-center justify-center">
                  <Image
                    src="/pickup-truck.png"
                    alt="Doorstep Pickup Truck"
                    width={180}
                    height={130}
                    className="w-full h-full object-contain drop-shadow-2xl"
                  />
                </div>
                <div className="text-[11px] text-emerald-200/80 text-center font-medium mt-1">
                  100% Free Doorstep Collection • Zero Hidden Deductions
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
