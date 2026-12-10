"use client";

import { ExpenseDetailModal } from "../ExpenseDetailModal";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { hasProfileFeature } from "@/lib/custom-profiles";
import { formatCents } from "@/lib/money";
import { useOrderApprovals } from "@/lib/order-approvals";
import type { ExpenseListItem } from "@/lib/types";

/**
 * Custom profile feature "expenseApprovals": expenses waiting for approval, at the top of Approvals
 * (this tab already needs Approvals → View; SERVER requires Approvals → Approve to decide). They count
 * in no total until approved; a decision changes only an expense still waiting.
 */
export function PendingExpenses({ onDecided }: { onDecided?: () => void } = {}) {
  const { profiles } = useOrderApprovals();
  const enabled = hasProfileFeature(profiles, "expenseApprovals");
  const [pending, setPending] = useState<ExpenseListItem[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Tapping a card opens its details (Approve / Reject are there too).
  const [openExpense, setOpenExpense] = useState<ExpenseListItem | null>(null);

  const load = useCallback(() => {
    api
      .listExpenses()
      .then((list) => setPending(list.filter((expense) => expense.status === "active" && expense.approvalStatus === "pending")))
      .catch(() => setPending([]));
  }, []);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  if (!enabled || !pending || pending.length === 0) return null;

  async function decide(expense: ExpenseListItem, approve: boolean): Promise<void> {
    if (!approve && !reason.trim()) return setError("Give a reason for rejecting it.");
    setBusyId(expense.id);
    setError(null);
    try {
      if (approve) await api.approveExpense(expense.id);
      else await api.rejectExpense(expense.id, reason.trim());
      setRejectingId(null);
      setReason("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't go through.");
    } finally {
      setBusyId(null);
      load();
      onDecided?.();
    }
  }

  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-bold text-navy/50">Expenses awaiting approval</p>
      {error && <p className="mb-2 rounded border border-red/30 bg-red/10 px-3 py-2 text-xs font-semibold text-red">{error}</p>}
      <div className="space-y-2">
        {pending.map((expense) => (
          <div key={expense.id} className="rounded-lg border-l-4 border-l-orange-500 bg-white p-3.5 shadow-sm">
            <button type="button" onClick={() => setOpenExpense(expense)} className="flex w-full items-start justify-between gap-2 text-left">
              <div className="min-w-0">
                <p className="font-bold text-navy">
                  {expense.expenseNumber} · {expense.categoryName}
                </p>
                <p className="text-xs text-navy/50">
                  {expense.locationName} · {expense.paymentMethodName ?? ""}
                  {expense.paidBy ? ` · by ${expense.paidBy}` : ""}
                </p>
                {expense.description && (
                  <p className="text-xs text-navy/50" data-no-relabel>
                    {expense.description}
                  </p>
                )}
              </div>
              <p className="flex-none font-display text-sm text-navy">{formatCents(expense.amountCents, expense.currency)}</p>
            </button>
            {rejectingId === expense.id ? (
              <div className="mt-2.5 space-y-2">
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  placeholder="Why is it rejected?"
                  className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm text-navy focus:border-blue focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setRejectingId(null)} className="rounded-lg border border-navy/15 py-2 text-xs font-bold text-navy">
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void decide(expense, false)}
                    className="rounded-lg bg-red py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => {
                    setReason("");
                    setRejectingId(expense.id);
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-red/30 bg-red/5 py-2 text-xs font-bold text-red disabled:opacity-50"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => (hasProfileFeature(profiles, "expenseAdvanceFields") ? setOpenExpense(expense) : void decide(expense, true))}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-green py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyId === expense.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-3.5" aria-hidden="true" />}
                  Approve
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {openExpense && (
        <ExpenseDetailModal
          expense={openExpense}
          onClose={() => setOpenExpense(null)}
          canDecide
          onDecided={() => {
            setOpenExpense(null);
            load();
            onDecided?.();
          }}
        />
      )}
    </div>
  );
}
