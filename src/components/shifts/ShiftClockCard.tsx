"use client";

import { useState } from "react";
import { Timer } from "lucide-react";
import type { MyShiftState, ShiftItem } from "@/lib/types";
import { EndShiftSheet } from "./EndShiftSheet";
import { clockTime, useElapsed } from "./shift-ui";

/** The dashboard's running shift clock (custom profile "shiftTracking") with the End Shift button. */
export function ShiftClockCard({ shift, onChanged }: { shift: ShiftItem; onChanged: (state: MyShiftState) => void }) {
  const elapsed = useElapsed(shift.startedAt);
  const [ending, setEnding] = useState(false);
  return (
    <div className="px-4 pt-4">
      <section className="flex items-center gap-3 rounded-xl bg-navy p-4 text-white shadow-sm">
        <span className="grid size-11 flex-none place-items-center rounded-full bg-green-lt/20 text-green-lt">
          <Timer className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-white/60">On shift since {clockTime(shift.startedAt)}</p>
          <p className="font-mono text-2xl font-bold tabular-nums">{elapsed}</p>
        </div>
        <button type="button" onClick={() => setEnding(true)} className="flex-none rounded-lg bg-red px-3.5 py-2.5 text-sm font-bold text-white">
          End shift
        </button>
      </section>
      {ending && (
        <EndShiftSheet
          shift={shift}
          late={false}
          onClose={() => setEnding(false)}
          onEnded={(state) => {
            setEnding(false);
            onChanged(state);
          }}
        />
      )}
    </div>
  );
}
