"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  Scale,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  Loader2,
  IndianRupee,
  Truck,
} from "lucide-react";

export interface WeighmentRow {
  category: string;
  rate: number;
  actualWeight: number;
}

const DEFAULT_CATEGORIES: WeighmentRow[] = [
  { category: "Paper", rate: 14, actualWeight: 0 },
  { category: "Plastic", rate: 12, actualWeight: 0 },
  { category: "Metal", rate: 32, actualWeight: 0 },
  { category: "E-Waste", rate: 45, actualWeight: 0 },
  { category: "Copper & Brass", rate: 450, actualWeight: 0 },
  { category: "Other Scrap", rate: 10, actualWeight: 0 },
];

export interface PickupWeighmentTarget {
  id: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  locality?: string;
  city?: string;
  pincode?: string;
  collectorName?: string | null;
  upiId?: string | null;
  payoutRef?: string | null;
  items?: Array<{ category?: string; name?: string; rate?: number; actualWeight?: number; estimatedWeight?: number }> | null;
  finalBreakdown?: Array<{ category: string; rate: number; actualWeight: number }> | null;
  totalPayoutInr?: number | null;
  actualWeightKg?: number | null;
  [key: string]: unknown;
}

interface AdminWeighmentModalProps {
  isOpen: boolean;
  pickup: PickupWeighmentTarget | null;
  onClose: () => void;
  onSuccess: (updatedPickup: unknown) => void;
}

export default function AdminWeighmentModal({
  isOpen,
  pickup,
  onClose,
  onSuccess,
}: AdminWeighmentModalProps) {
  const [rows, setRows] = useState<WeighmentRow[]>(DEFAULT_CATEGORIES);
  const [upiId, setUpiId] = useState("");
  const [payoutRef, setPayoutRef] = useState("");
  const [collectorName, setCollectorName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Initialize modal state when pickup changes
  useEffect(() => {
    if (pickup) {
      setUpiId(pickup.upiId || "");
      setCollectorName(pickup.collectorName || "Ramesh Kumar (Van 04)");
      setPayoutRef(
        pickup.payoutRef || `UPI-${Date.now().toString().slice(-8).toUpperCase()}`
      );
      setErrorMessage(null);

      // Pre-fill categories from pickup items if available
      if (Array.isArray(pickup.items) && pickup.items.length > 0) {
        const customRows: WeighmentRow[] = pickup.items.map((i) => ({
          category: i.category || i.name || "Scrap",
          rate: Number(i.rate) || 15,
          actualWeight: Number(i.actualWeight) || Number(i.estimatedWeight) || 0,
        }));

        // Ensure all major categories are accessible
        DEFAULT_CATEGORIES.forEach((def) => {
          if (!customRows.some((r) => r.category.toLowerCase() === def.category.toLowerCase())) {
            customRows.push(def);
          }
        });
        setRows(customRows);
      } else if (Array.isArray(pickup.finalBreakdown) && pickup.finalBreakdown.length > 0) {
        setRows(
          pickup.finalBreakdown.map((i) => ({
            category: i.category,
            rate: Number(i.rate) || 15,
            actualWeight: Number(i.actualWeight) || 0,
          }))
        );
      } else {
        setRows(DEFAULT_CATEGORIES);
      }
    }
  }, [pickup, isOpen]);

  // Calculations
  const { totalWeightKg, totalPayoutInr, activeBreakdown } = useMemo(() => {
    let totalWeight = 0;
    let totalPayout = 0;
    const active: Array<{ category: string; rate: number; actualWeight: number; subtotal: number }> = [];

    rows.forEach((r) => {
      const weight = Math.max(0, Number(r.actualWeight) || 0);
      const rate = Math.max(0, Number(r.rate) || 0);
      const subtotal = Math.round(weight * rate);

      totalWeight += weight;
      totalPayout += subtotal;

      if (weight > 0) {
        active.push({
          category: r.category,
          rate,
          actualWeight: weight,
          subtotal,
        });
      }
    });

    return {
      totalWeightKg: Math.round(totalWeight * 10) / 10,
      totalPayoutInr: totalPayout,
      activeBreakdown: active,
    };
  }, [rows]);

  const handleWeightChange = (index: number, val: string) => {
    const num = parseFloat(val);
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, actualWeight: isNaN(num) ? 0 : num } : r))
    );
  };

  const handleRateChange = (index: number, val: string) => {
    const num = parseFloat(val);
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, rate: isNaN(num) ? 0 : num } : r))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickup) return;

    if (totalWeightKg <= 0) {
      setErrorMessage("Please enter measured actual weight for at least one category.");
      return;
    }

    if (totalPayoutInr <= 0) {
      setErrorMessage("Total payout must be greater than zero.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const payload = {
        status: "COMPLETED",
        collectorName: collectorName.trim() || undefined,
        actualWeightKg: totalWeightKg,
        totalPayoutInr: totalPayoutInr,
        finalPayoutInr: totalPayoutInr,
        finalBreakdown: activeBreakdown.length > 0 ? activeBreakdown : rows,
        upiId: upiId.trim() || null,
        payoutRef: payoutRef.trim() || `UPI-TXN-${Date.now().toString().slice(-6)}`,
        payoutStatus: "PAID",
      };

      const res = await fetch(`/api/admin/pickups/${encodeURIComponent(pickup.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit verified weighment.");
      }

      onSuccess(data.pickup);
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to update weighment and complete payout.";
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !pickup) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F19] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Verify Weight & Complete Payout
                </h3>
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                  #KB-{pickup.id.slice(-6).toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Record actual scale readings, calculate exact payout, and settle via UPI.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Customer & Location Summary Card */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">Customer</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate block">
                {pickup.customerName}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Phone</span>
              <span className="font-mono text-slate-900 dark:text-white truncate block">
                +91 {pickup.customerPhone}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Location</span>
              <span className="text-slate-900 dark:text-white truncate block">
                {pickup.locality}, {pickup.city}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Est. Load</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 block">
                {pickup.estimatedLoad || "Standard"}
              </span>
            </div>
          </div>

          {/* Collector Assignment Row */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-zinc-300 mb-1">
              Field Doorstep Collector Name
            </label>
            <div className="relative">
              <Truck className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="e.g. Ramesh Kumar (Doorstep Van 04)"
                value={collectorName}
                onChange={(e) => setCollectorName(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0B0F19] border border-slate-200 dark:border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Weighment Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-bold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-emerald-600" />
                Actual Measured Weights (Electronic Scale)
              </label>
              <span className="text-[11px] text-slate-400 font-mono">
                {activeBreakdown.length} active categories
              </span>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-[#0B0F19] text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-3">Scrap Category</th>
                    <th className="py-2 px-3 w-28 text-right">Rate (₹/kg)</th>
                    <th className="py-2 px-3 w-32 text-right">Actual Wt (kg)</th>
                    <th className="py-2 px-3 w-28 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {rows.map((row, idx) => {
                    const rowSubtotal = Math.round(
                      (Number(row.actualWeight) || 0) * (Number(row.rate) || 0)
                    );
                    const isPositive = Number(row.actualWeight) > 0;

                    return (
                      <tr
                        key={row.category}
                        className={isPositive ? "bg-emerald-50/40 dark:bg-emerald-950/20" : ""}
                      >
                        <td className="py-2 px-3 font-semibold text-slate-900 dark:text-zinc-200">
                          {row.category}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={row.rate}
                            onChange={(e) => handleRateChange(idx, e.target.value)}
                            className="w-20 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded px-2 py-1 text-right text-xs font-mono font-bold text-slate-800 dark:text-zinc-200 focus:outline-none focus:border-emerald-500"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.1"
                            placeholder="0.0"
                            value={row.actualWeight === 0 ? "" : row.actualWeight}
                            onChange={(e) => handleWeightChange(idx, e.target.value)}
                            className="w-24 bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-right text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:border-emerald-500"
                          />
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          ₹{rowSubtotal.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Grand Totals Highlight Bar */}
          <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-600 to-[#15803D] text-white flex items-center justify-between shadow-md">
            <div>
              <span className="text-xs uppercase tracking-wider text-emerald-100 font-semibold block">
                Total Certified Weight
              </span>
              <span className="text-xl font-black font-mono">
                {totalWeightKg} kg
              </span>
            </div>

            <div className="text-right">
              <span className="text-xs uppercase tracking-wider text-emerald-100 font-semibold block">
                Final UPI Payout Amount
              </span>
              <span className="text-2xl font-black font-mono flex items-center justify-end gap-0.5">
                <IndianRupee className="w-5 h-5" />
                {totalPayoutInr.toLocaleString("en-IN")}
              </span>
            </div>
          </div>

          {/* UPI Settlement Inputs */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 space-y-3">
            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              UPI Bank Payout Verification
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 mb-1">
                  Customer UPI ID / VPA
                </label>
                <input
                  type="text"
                  placeholder="e.g. customer@okhdfcbank"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-zinc-400 mb-1">
                  UPI / Bank UTR Reference
                </label>
                <input
                  type="text"
                  placeholder="e.g. UPI-2026-948194"
                  value={payoutRef}
                  onChange={(e) => setPayoutRef(e.target.value)}
                  className="w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Submit Actions */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting || totalWeightKg <= 0}
              className="px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white font-bold text-xs flex items-center gap-2 shadow-md transition cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Settle Payout & Complete...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm Weighment & Settle ₹{totalPayoutInr.toLocaleString("en-IN")}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
