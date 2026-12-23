"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, UserX } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { ShiftItem, ShiftList, ShiftSummary } from "@/lib/types";
import { BottomSheet } from "../BottomSheet";
import { FilterChip } from "../FilterChip";
import { clockTime, hoursLabel, ShiftSummaryView, shiftDayLabel } from "../shifts/shift-ui";

const RANGES = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
] as const;

function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00.000Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Shifts (custom profile "shiftTracking"). A Super Admin sees everyone's: who is on shift today, who
 * hasn't started, every past shift with its summary, hours per person, and Reopen for a shift ended
 * by mistake today. Everyone else sees their own.
 */
export function ShiftsTab({ isSuperAdmin, openShiftId, onOpened }: { isSuperAdmin: boolean; openShiftId: string | null; onOpened: () => void }) {
  const [days, setDays] = useState<number>(7);
  const [list, setList] = useState<ShiftList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(openShiftId);

  const load = useCallback(() => {
    api
      .listShifts()
      .then((first) => (days === 7 ? first : api.listShifts({ from: daysBefore(first.today, days), to: first.today })))
      .then(setList)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load shifts."));
  }, [days]);

  useEffect(load, [load]);
  useEffect(() => {
    if (openShiftId) onOpened();
  }, [openShiftId, onOpened]);

  const byDay = useMemo(() => {
    const groups = new Map<string, ShiftItem[]>();
    for (const item of list?.items ?? []) groups.set(item.shiftDate, [...(groups.get(item.shiftDate) ?? []), item]);
    return [...groups.entries()];
  }, [list]);

  const totals = useMemo(() => {
    const people = new Map<string, { name: string; minutes: number; shifts: number }>();
    for (const item of list?.items ?? []) {
      const row = people.get(item.employeeId) ?? { name: item.employeeName, minutes: 0, shifts: 0 };
      row.minutes += item.minutes;
      row.shifts += 1;
      people.set(item.employeeId, row);
    }
    return [...people.values()].sort((a, b) => b.minutes - a.minutes);
  }, [list]);

  return (
    <div className="pb-10">
      <div className="sticky top-[60px] z-10 flex gap-1.5 overflow-x-auto border-b border-navy/10 bg-cream-dark/95 px-4 py-3 backdrop-blur [scrollbar-width:none]">
        {RANGES.map((r) => (
          <FilterChip key={r.days} label={r.label} active={days === r.days} onClick={() => setDays(r.days)} />
        ))}
      </div>

      <div className="space-y-4 px-4 py-4">
        {error && <div className="rounded border border-red/30 bg-red/10 px-4 py-3 text-sm font-semibold text-red">{error}</div>}
        {!list && !error && <p className="py-10 text-center text-sm text-navy/50">Loading…</p>}

        {list?.notStartedToday && list.notStartedToday.length > 0 && (
          <section className="rounded-lg bg-white p-4 shadow-sm">
            <p className="flex items-center gap-2 text-sm font-bold text-navy">
              <UserX className="size-4 text-gold-text" aria-hidden="true" />
              Not started today
            </p>
            <p className="mt-1 text-sm text-navy/70">{list.notStartedToday.map((e) => e.employeeName).join(", ")}</p>
          </section>
        )}

        {isSuperAdmin && totals.length > 0 && (
          <section className="rounded-lg bg-white p-4 shadow-sm">
            <p className="text-sm font-bold text-navy">Hours worked</p>
            {totals.map((t) => (
              <div key={t.name} className="flex justify-between py-1 text-sm">
                <span className="text-navy/70">
                  {t.name} · {t.shifts} shift{t.shifts === 1 ? "" : "s"}
                </span>
                <span className="font-semibold text-navy">{hoursLabel(t.minutes)}</span>
              </div>
            ))}
          </section>
        )}

        {list && list.items.length === 0 && <p className="py-10 text-center text-sm text-navy/50">No shifts in this period.</p>}

        {byDay.map(([day, items]) => (
          <section key={day}>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-navy/50">{day === list?.today ? "Today" : shiftDayLabel(day)}</p>
            <div className="space-y-2">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="flex w-full items-center gap-3 rounded-lg bg-white p-3 text-left shadow-sm"
                >
                  <span className={`size-2.5 flex-none rounded-full ${item.endedAt ? "bg-navy/25" : "bg-green-lt"}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-navy">{item.employeeName}</span>
                    <span className="block text-xs text-navy/60">
                      {clockTime(item.startedAt)} – {item.endedAt ? clockTime(item.endedAt) : "on shift"}
                      {item.closedLateAt ? " · ended late" : ""}
                      {item.reopenedAt ? " · reopened" : ""}
                    </span>
                  </span>
                  <span className="text-sm font-semibold text-navy">{hoursLabel(item.minutes)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      {selectedId && (
        <ShiftDetailSheet
          shiftId={selectedId}
          today={list?.today ?? null}
          canReopen={isSuperAdmin}
          onClose={() => setSelectedId(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}

function ShiftDetailSheet({
  shiftId,
  today,
  canReopen,
  onClose,
  onChanged,
}: {
  shiftId: string;
  today: string | null;
  canReopen: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<{ shift: ShiftItem; summary: ShiftSummary } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getShift(shiftId)
      .then(setDetail)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load this shift."));
  }, [shiftId]);

  async function reopen(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const shift = await api.reopenShift(shiftId);
      setDetail((d) => (d ? { ...d, shift } : d));
      setConfirming(false);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reopen this shift.");
    } finally {
      setBusy(false);
    }
  }

  const shift = detail?.shift;
  const reopenable = canReopen && shift?.endedAt && shift.shiftDate === today;

  return (
    <BottomSheet title={shift?.employeeName ?? "Shift"} subtitle={shift ? shiftDayLabel(shift.shiftDate) : undefined} onClose={onClose}>
      {error && <div className="mb-3 rounded border border-red/30 bg-red/10 px-3 py-2 text-sm font-semibold text-red">{error}</div>}
      {!detail && !error && <p className="py-6 text-center text-sm text-navy/50">Loading…</p>}
      {detail && <ShiftSummaryView shift={detail.shift} summary={detail.summary} />}
      {reopenable &&
        (confirming ? (
          <div className="mt-4 rounded-lg border-2 border-gold/40 bg-gold/10 p-3">
            <p className="text-sm font-bold text-navy">Reopen {shift.employeeName}&apos;s shift?</p>
            <p className="mt-1 text-xs text-navy/70">They carry on in the same shift and must end it again when they finish.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-lg border border-navy/20 bg-white py-2.5 text-sm font-bold text-navy">
                Cancel
              </button>
              <button type="button" disabled={busy} onClick={() => void reopen()} className="rounded-lg bg-navy py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {busy ? "Reopening…" : "Yes, reopen"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-navy/20 py-3 text-sm font-bold text-navy"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Reopen shift
          </button>
        ))}
    </BottomSheet>
  );
}
