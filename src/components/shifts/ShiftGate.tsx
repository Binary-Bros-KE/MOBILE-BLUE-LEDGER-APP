"use client";

import { useEffect, useState } from "react";
import { CalendarCheck, Clock, LogOut, PlayCircle, RefreshCw } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { MyShiftState, ShiftSummary } from "@/lib/types";
import { BottomSheet } from "../BottomSheet";
import { EndShiftSheet } from "./EndShiftSheet";
import { clockTime, hoursLabel, ShiftSummaryView, shiftDayLabel } from "./shift-ui";

/**
 * Shown instead of the app to an employee who must be on shift (custom profile "shiftTracking") and
 * isn't: start today's shift (after an "are you sure"), end an earlier day's open shift first, or, once
 * today's has ended, wait for tomorrow (a Super Admin can reopen it). SERVER refuses everything else
 * with SHIFT_REQUIRED until the shift is open, so this screen is the only way in.
 */
export function ShiftGate({
  state,
  employeeName,
  onChanged,
  onRefresh,
  onSignOut,
}: {
  state: MyShiftState;
  employeeName: string;
  onChanged: (state: MyShiftState) => void;
  onRefresh: () => void;
  onSignOut: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const endedToday = state.current?.endedAt ? state.current : null;

  useEffect(() => {
    if (!viewing || !endedToday) return;
    api
      .getShift(endedToday.id)
      .then((r) => setSummary(r.summary))
      .catch(() => {
        // The times are shown without it.
      });
  }, [viewing, endedToday]);

  async function start(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.startShift());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start your shift. Check your connection and try again.");
      setConfirming(false);
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  const firstName = employeeName.split(" ")[0] || employeeName;
  const greeting = now.getHours() < 12 ? "Good morning" : now.getHours() < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex min-h-screen flex-col bg-navy px-5 py-8 text-white">
      <div className="flex items-center gap-2">
        <img src="/BLUE_LEDGER.png" alt="" className="size-7" />
        <span className="font-display text-sm">Blue Ledger</span>
      </div>

      <div className="mx-auto mt-10 w-full max-w-sm flex-1">
        <p className="text-sm text-white/60">{greeting},</p>
        <h1 className="font-display text-2xl">{firstName}</h1>
        <p className="mt-1 text-sm text-white/60">
          {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · {clockTime(now.toISOString())}
        </p>

        <div className="mt-8 rounded-2xl bg-white p-5 text-navy shadow-lg">
          {state.unclosed ? (
            <>
              <div className="flex items-center gap-2 text-gold-text">
                <Clock className="size-5" aria-hidden="true" />
                <p className="font-bold">A shift is still open</p>
              </div>
              <p className="mt-2 text-sm text-navy/70">
                Your shift of {shiftDayLabel(state.unclosed.shiftDate)} (started {clockTime(state.unclosed.startedAt)}) was never ended. End it before you start today&apos;s.
              </p>
              <button type="button" onClick={() => setEnding(true)} className="mt-4 w-full rounded-lg bg-red py-3 text-sm font-bold text-white">
                End that shift
              </button>
            </>
          ) : endedToday ? (
            <>
              <div className="flex items-center gap-2 text-green">
                <CalendarCheck className="size-5" aria-hidden="true" />
                <p className="font-bold">Today&apos;s shift has ended</p>
              </div>
              <p className="mt-2 text-sm text-navy/70">
                {clockTime(endedToday.startedAt)} – {clockTime(endedToday.endedAt!)} ({hoursLabel(endedToday.minutes)}). You can start your next shift tomorrow. Ended it by mistake? Ask a Super Admin to reopen it.
              </p>
              <button type="button" onClick={() => setViewing(true)} className="mt-4 w-full rounded-lg border border-navy/20 py-3 text-sm font-bold text-navy">
                View shift summary
              </button>
            </>
          ) : confirming ? (
            <>
              <p className="font-bold">Start your shift now?</p>
              <p className="mt-2 text-sm text-navy/70">
                Your Super Admin will be told you started at {clockTime(now.toISOString())}. You can only start one shift a day.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-navy/20 py-3 text-sm font-bold text-navy">
                  Not yet
                </button>
                <button type="button" disabled={busy} onClick={() => void start()} className="rounded-lg bg-green py-3 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? "Starting…" : "Yes, start"}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="font-bold">Start your shift to use the system</p>
              <p className="mt-2 text-sm text-navy/70">Your hours are counted from the moment you start until you end your shift.</p>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-green py-3.5 text-base font-bold text-white"
              >
                <PlayCircle className="size-5" aria-hidden="true" />
                Start shift
              </button>
            </>
          )}
          {error && <div className="mt-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-sm font-semibold text-red">{error}</div>}
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <button type="button" onClick={onRefresh} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white/70 hover:bg-white/10">
            <RefreshCw className="size-4" aria-hidden="true" />
            Check again
          </button>
          <button type="button" onClick={onSignOut} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white/70 hover:bg-white/10">
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>

      {ending && state.unclosed && (
        <EndShiftSheet
          shift={state.unclosed}
          late
          onClose={() => setEnding(false)}
          onEnded={(next) => {
            setEnding(false);
            onChanged(next);
          }}
        />
      )}
      {viewing && endedToday && (
        <BottomSheet title="Today's shift" onClose={() => setViewing(false)}>
          <ShiftSummaryView shift={endedToday} summary={summary} />
        </BottomSheet>
      )}
    </div>
  );
}
