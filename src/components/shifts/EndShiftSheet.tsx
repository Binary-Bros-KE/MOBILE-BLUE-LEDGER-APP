"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { MyShiftState, ShiftItem, ShiftSummary } from "@/lib/types";
import { BottomSheet } from "../BottomSheet";
import { clockTime, ShiftSummaryView, shiftDayLabel } from "./shift-ui";

/**
 * Ending a shift: its summary so far, then an "are you sure" step (one shift a day, so an ended shift
 * can't be started again today), then the final summary. `late` = a shift from an earlier day that was
 * never ended: the employee picks the time they actually finished that day (SERVER checks it).
 */
export function EndShiftSheet({
  shift,
  late,
  onClose,
  onEnded,
}: {
  shift: ShiftItem;
  late: boolean;
  onClose: () => void;
  onEnded: (state: MyShiftState) => void;
}) {
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [finishTime, setFinishTime] = useState("");
  const [step, setStep] = useState<"review" | "confirm" | "done">("review");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState<{ shift: ShiftItem; summary: ShiftSummary; state: MyShiftState } | null>(null);

  useEffect(() => {
    api
      .getShift(shift.id)
      .then((r) => setSummary(r.summary))
      .catch(() => {
        // The summary is shown again after ending; ending itself doesn't need it.
      });
  }, [shift.id]);

  const finishedAt = late && finishTime ? new Date(`${shift.shiftDate}T${finishTime}:00`) : null;

  function review(): void {
    setError(null);
    if (late) {
      if (!finishedAt || Number.isNaN(finishedAt.getTime())) {
        setError(`Pick the time you finished on ${shiftDayLabel(shift.shiftDate)}.`);
        return;
      }
      if (finishedAt.getTime() <= Date.parse(shift.startedAt)) {
        setError(`Pick a time after you started (${clockTime(shift.startedAt)}).`);
        return;
      }
    }
    setStep("confirm");
  }

  async function end(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await api.endShift(shift.id, finishedAt?.toISOString());
      setEnded(result);
      setStep("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not end the shift. Check your connection and try again.");
      setStep("review");
    } finally {
      setBusy(false);
    }
  }

  function close(): void {
    if (ended) onEnded(ended.state);
    else onClose();
  }

  return (
    <BottomSheet
      title={step === "done" ? "Shift ended" : late ? `End your shift of ${shiftDayLabel(shift.shiftDate)}` : "End shift"}
      subtitle={step === "done" ? "Your Super Admin has been told." : `Started ${clockTime(shift.startedAt)}`}
      onClose={close}
    >
      {step === "done" && ended ? (
        <div className="space-y-4">
          <ShiftSummaryView shift={ended.shift} summary={ended.summary} />
          <button type="button" onClick={close} className="w-full rounded-lg bg-navy py-3 text-sm font-bold text-white">
            Done
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {late && (
            <div className="rounded-lg border border-gold/40 bg-gold/10 p-3">
              <p className="text-sm font-semibold text-navy">
                This shift was never ended. What time did you finish work on {shiftDayLabel(shift.shiftDate)}?
              </p>
              <input
                type="time"
                value={finishTime}
                onChange={(e) => {
                  setFinishTime(e.target.value);
                  setStep("review");
                }}
                className="mt-2 w-full rounded-lg border border-navy/20 bg-white px-3 py-2.5 text-base text-navy"
              />
              <p className="mt-1 text-xs text-navy/50">Your Super Admin sees that this was entered late.</p>
            </div>
          )}
          <ShiftSummaryView shift={finishedAt ? { ...shift, endedAt: finishedAt.toISOString() } : shift} summary={summary} />
          {error && <div className="rounded border border-red/30 bg-red/10 px-3 py-2 text-sm font-semibold text-red">{error}</div>}
          {step === "review" ? (
            <button type="button" onClick={review} className="w-full rounded-lg bg-red py-3 text-sm font-bold text-white">
              End shift
            </button>
          ) : (
            <div className="rounded-lg border-2 border-red/40 bg-red/5 p-3">
              <p className="text-sm font-bold text-navy">Are you sure you want to end your shift?</p>
              <p className="mt-1 text-xs text-navy/70">
                {late
                  ? `It will be recorded as ended at ${finishedAt ? clockTime(finishedAt.toISOString()) : ""} on ${shiftDayLabel(shift.shiftDate)}.`
                  : "You can only start one shift a day: once it's ended you can't start again today unless a Super Admin reopens it."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => setStep("review")} className="rounded-lg border border-navy/20 bg-white py-2.5 text-sm font-bold text-navy">
                  Not yet
                </button>
                <button type="button" disabled={busy} onClick={() => void end()} className="rounded-lg bg-red py-2.5 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? "Ending…" : "Yes, end it"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
