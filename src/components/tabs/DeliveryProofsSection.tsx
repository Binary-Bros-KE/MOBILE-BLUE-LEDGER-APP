"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import type { OrderRequestDetail } from "@/lib/types";

/** A phone photo shrunk before upload (at most 1600px, JPEG): a few hundred KB instead of a few MB,
 * so it goes up quickly on mobile data. SERVER re-encodes it again either way. */
async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

function ProofThumb({ orderId, proofId, onOpen, onRemove }: { orderId: string; proofId: string; onOpen: (url: string) => void; onRemove: (() => void) | null }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    api
      .deliveryProofImage(orderId, proofId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [orderId, proofId]);

  return (
    <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-navy/10 bg-cream-dark">
      {url ? (
        <button type="button" onClick={() => onOpen(url)} className="block size-full" aria-label="View photo">
          {/* eslint-disable-next-line @next/next/no-img-element -- an object URL, not a static asset */}
          <img src={url} alt="Signed delivery note" className="size-full object-cover" />
        </button>
      ) : (
        <div className="grid size-full place-items-center">
          <Loader2 className="size-4 animate-spin text-navy/30" aria-hidden="true" />
        </div>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove photo"
          className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-navy/70 text-white"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Photos of the signed delivery note (custom profile feature "deliveryProof"): the storekeeper prints
 * the delivery note, has it signed, photographs it and attaches it here. Until one is attached the
 * order can't be marked delivered or completed (SERVER enforces it too).
 */
export function DeliveryProofsSection({ order, onChanged }: { order: OrderRequestDetail; onChanged: (order: OrderRequestDetail) => void }) {
  const proofs = order.deliveryProofs ?? [];
  const canAttach = Boolean(order.actions.attachProof);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  if (!order.proofRequired || !["released", "delivered", "completed"].includes(order.status)) return null;
  // A completed order shows its photos, if any, never the prompt.
  if (order.status === "completed" && proofs.length === 0) return null;

  async function upload(file: File): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.addDeliveryProof(order.id, await shrinkPhoto(file)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The photo didn't upload — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void upload(file);
  }

  async function remove(proofId: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.removeDeliveryProof(order.id, proofId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "That didn't go through — try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`rounded-lg border p-3 ${proofs.length === 0 ? "border-amber-400/60 bg-amber-50" : "border-navy/10"}`}>
      <p className="text-[11px] font-extrabold tracking-wide text-navy/60 uppercase">Signed delivery note</p>
      {proofs.length === 0 && (
        <p className="mt-1 text-xs font-semibold text-amber-800">
          Please upload the signed delivery note to complete.
        </p>
      )}
      {proofs.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {proofs.map((proof) => (
            <ProofThumb
              key={proof.id}
              orderId={order.id}
              proofId={proof.id}
              onOpen={setViewing}
              onRemove={canAttach && !busy ? () => void remove(proof.id) : null}
            />
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-xs font-semibold text-red">{error}</p>}
      {canAttach && (
        <>
          {/* capture: straight to the camera, back into the app with the photo; the other: the gallery. */}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={pick} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => cameraRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg bg-blue py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
              Take photo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="flex items-center justify-center gap-2 rounded-lg border border-blue/30 bg-white py-2.5 text-sm font-bold text-blue disabled:opacity-50"
            >
              <ImageIcon className="size-4" aria-hidden="true" />
              Gallery
            </button>
          </div>
        </>
      )}

      {viewing && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-3" onClick={() => setViewing(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- an object URL, not a static asset */}
          <img src={viewing} alt="Signed delivery note" className="max-h-full max-w-full object-contain" />
          <button type="button" aria-label="Close" className="absolute top-4 right-4 grid size-9 place-items-center rounded-full bg-white/20 text-white">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
