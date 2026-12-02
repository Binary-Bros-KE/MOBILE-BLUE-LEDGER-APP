import { formatCents } from "./money";
import { relabel } from "./relabel";
import type { DeliveryRiderDetails, MobileDeliveryNote, SharedDocument } from "./types";

/** Characters per line in the printer's default font — 58mm and 80mm are the two paper widths
 * thermal receipt printers come in. */
export const LINE_WIDTH: Record<58 | 80, number> = { 58: 32, 80: 48 };

const ESC = 0x1b;
const GS = 0x1d;

/** Every cheap thermal printer's default code page agrees on plain ASCII and almost nothing else —
 * so typographic punctuation and accents are folded to ASCII rather than printing as garbage. */
function toPrintable(text: string): string {
  return relabel(text)
    .replace(/[‘’‚]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[·•]/g, "-")
    .replace(/[  ]/g, " ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E\n]/g, "?");
}

/** Minimal ESC/POS writer — just the commands a receipt needs (init, align, bold, double size, feed,
 * cut), so nothing printer-model-specific creeps in. */
export class EscPosWriter {
  private bytes: number[] = [ESC, 0x40]; // ESC @ — reset the printer to a known state
  constructor(readonly width: number) {}

  private raw(...values: number[]): this {
    this.bytes.push(...values);
    return this;
  }

  align(where: "left" | "center" | "right"): this {
    return this.raw(ESC, 0x61, where === "left" ? 0 : where === "center" ? 1 : 2);
  }

  bold(on: boolean): this {
    return this.raw(ESC, 0x45, on ? 1 : 0);
  }

  /** Double width + height — for the shop name and the total. Halves the usable line width. */
  big(on: boolean): this {
    return this.raw(GS, 0x21, on ? 0x11 : 0x00);
  }

  text(line: string): this {
    for (const ch of toPrintable(line)) this.bytes.push(ch.charCodeAt(0));
    return this.raw(0x0a);
  }

  /** Word-wraps to the line width (long product names). */
  wrapped(line: string, width = this.width): this {
    const words = toPrintable(line).split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      if (!current) current = word.slice(0, width);
      else if (current.length + 1 + word.length <= width) current += ` ${word}`;
      else {
        this.text(current);
        current = word.slice(0, width);
      }
    }
    if (current) this.text(current);
    return this;
  }

  /** "Label ........ value" on one line; the label is cut short if both don't fit. */
  row(left: string, right: string): this {
    const r = toPrintable(right);
    const l = toPrintable(left).slice(0, Math.max(0, this.width - r.length - 1));
    return this.text(l + " ".repeat(Math.max(1, this.width - l.length - r.length)) + r);
  }

  divider(): this {
    return this.text("-".repeat(this.width));
  }

  feed(lines: number): this {
    return this.raw(ESC, 0x64, lines);
  }

  /** Partial cut — ignored by printers without a cutter. */
  cut(): this {
    return this.raw(GS, 0x56, 0x42, 0x00);
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

const KIND_LABEL: Record<SharedDocument["documentKind"], string> = { receipt: "RECEIPT", invoice: "INVOICE", quotation: "QUOTATION" };

/** Lays out a sale/invoice/quotation for a thermal printer — the same SharedDocument view-model
 * DocumentDetailModal renders and the PDF download uses, so the paper copy can't disagree with them. */
export function buildReceipt(doc: SharedDocument, paperWidth: 58 | 80): Uint8Array {
  const width = LINE_WIDTH[paperWidth];
  const money = (cents: number) => formatCents(cents, doc.currency);
  const w = new EscPosWriter(width);

  w.align("center").bold(true).big(true).wrapped(doc.businessName, Math.floor(width / 2)).big(false).bold(false);
  if (doc.physicalAddress) w.wrapped(doc.physicalAddress);
  if (doc.primaryPhone) w.text(`Tel: ${doc.primaryPhone}`);
  if (doc.receiptHeader) w.wrapped(doc.receiptHeader);

  w.align("left").divider();
  w.bold(true).text(`${KIND_LABEL[doc.documentKind]}${doc.documentNumber ? ` ${doc.documentNumber}` : ""}`).bold(false);
  w.text(doc.dateLabel);
  if (doc.branchName) w.text(doc.branchName);
  if (doc.employeeName) w.text(`Served by: ${doc.employeeName}`);
  if (doc.customerName) w.text(`Customer: ${doc.customerName}`);
  if (doc.approvedVoid) w.bold(true).text("*** VOIDED ***").bold(false);
  w.divider();

  for (const item of [...doc.items, ...doc.extraLines]) {
    w.wrapped(item.name);
    w.row(`  ${item.quantity} x ${money(item.unitPriceCents)}`, money(item.lineTotalCents));
    if (item.discountAmountCents > 0) w.row("  Discount", `-${money(item.discountAmountCents)}`);
  }
  w.divider();

  if (doc.discountAmountCents > 0) w.row("Total discount", `-${money(doc.discountAmountCents)}`);
  if (doc.addedTaxCents > 0) w.row("Tax", money(doc.addedTaxCents));
  else if (doc.taxAmountCents > 0 && doc.includeTaxBreakdown) w.row(`Incl. VAT ${doc.vatRatePercent}%`, money(doc.taxAmountCents));
  w.bold(true).row("TOTAL", money(doc.grandTotalCents)).bold(false);

  if (doc.documentKind === "receipt") {
    if (doc.payments.length > 1) {
      for (const p of doc.payments) w.row(p.paymentMethodName + (p.reference ? ` ${p.reference}` : ""), money(p.amountCents));
    } else if (doc.paymentMethodName) {
      w.row(doc.paymentMethodName + (doc.paymentReference ? ` ${doc.paymentReference}` : ""), money(doc.amountReceivedCents ?? doc.grandTotalCents));
    }
    if (doc.changeGivenCents && doc.changeGivenCents > 0) w.row("Change", money(doc.changeGivenCents));
  } else if (doc.documentKind === "invoice") {
    for (const p of doc.payments) w.row(`Paid (${p.paymentMethodName})`, money(p.amountCents));
    if (doc.balanceDueCents !== null) w.bold(true).row("BALANCE DUE", money(doc.balanceDueCents)).bold(false);
    if (doc.dueDate) w.text(`Due: ${doc.dueDate}`);
  } else if (doc.validUntil) {
    w.text(`Valid until: ${doc.validUntil}`);
  }

  if (doc.notes) {
    w.divider();
    w.wrapped(doc.notes);
  }

  w.divider().align("center");
  if (doc.receiptFooter) w.wrapped(doc.receiptFooter);
  else w.text("Thank you!");
  return w.feed(4).cut().toBytes();
}

/** Lays out a delivery note for a thermal printer — DESKTOP's own thermal delivery note
 * (printer-service.ts): who it goes to and who takes it, and no prices at all, since it travels with
 * the goods. */
export function buildDeliveryNote(note: MobileDeliveryNote, paperWidth: 58 | 80): Uint8Array {
  const width = LINE_WIDTH[paperWidth];
  const w = new EscPosWriter(width);
  const field = (label: string, value: string | null | undefined) => {
    if (value) w.wrapped(`${label}: ${value}`);
  };

  w.align("center").bold(true).big(true).wrapped(note.businessName, Math.floor(width / 2)).big(false).bold(false);
  if (note.primaryPhone) w.text(`Tel: ${note.primaryPhone}`);
  w.bold(true).text("DELIVERY NOTE").bold(false).text(note.deliveryNoteNumber);

  w.align("left").divider().bold(true).text("DELIVER TO").bold(false);
  field("Recipient", note.recipientName);
  field("Address", [note.deliveryAddress, note.town, note.country].filter(Boolean).join(", "));
  field("Notes", note.deliveryNotes);

  if ((note.goods ?? []).length > 0) {
    w.divider().bold(true).text("GOODS").bold(false);
    for (const good of note.goods ?? []) {
      w.bold(true).wrapped(`${good.quantity} x ${good.name}`).bold(false);
      if (good.detail) w.wrapped(`  ${good.detail}`);
    }
  }

  // Every rider in full: "RIDER", or "RIDER 1", "RIDER 2"… with a line between each.
  const riders: DeliveryRiderDetails[] = note.riderName
    ? [{ name: note.riderName, phone: note.riderPhone, company: note.riderCompany, vehicleDescription: note.riderVehicleDescription }, ...(note.otherRiderDetails ?? [])]
    : [];
  if (riders.length === 0) {
    w.divider().bold(true).text("RIDER").bold(false);
    field("Name", "Not assigned");
  }
  riders.forEach((rider, index) => {
    w.divider().bold(true).text(riders.length > 1 ? `RIDER ${index + 1}` : "RIDER").bold(false);
    field("Name", rider.name);
    field("Phone", rider.phone);
    field("Company", rider.company);
    field("Vehicle", rider.vehicleDescription);
  });

  w.divider();
  w.text(`${note.sourceDocumentLabel}: ${note.sourceDocumentNumber ?? "-"}`);
  w.wrapped(note.dateLabel);
  if (note.isDelivered) w.bold(true).text("DELIVERED").bold(false);
  w.align("center").divider().text("Received by: ____________");
  return w.feed(4).cut().toBytes();
}

/** "2026-12-03…" → "03/12/2026". */
function formDate(value: string | null | undefined): string | null {
  const day = value?.slice(0, 10).split("-");
  return day && day.length === 3 ? `${day[2]}/${day[1]}/${day[0]}` : null;
}

/** "14:30" → "2:30 PM". */
function formTime(value: string | null | undefined): string | null {
  const match = value?.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  return `${hours % 12 || 12}:${match[2]} ${hours < 12 ? "AM" : "PM"}`;
}

/** Splits text into lines of at most `width` characters, breaking between words. */
function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of toPrintable(text).split(/\s+/).filter(Boolean)) {
    if (!current) current = word.slice(0, width);
    else if (current.length + 1 + word.length <= width) current += ` ${word}`;
    else {
      lines.push(current);
      current = word.slice(0, width);
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

/**
 * The business's own delivery-note form (custom profile feature "formDeliveryNote") on a thermal
 * printer, following the on-screen preview (FormDeliveryNote.tsx): DELIVERY NOTE, No. and Date,
 * Customer Details, a No. / Product / Qty table with the total, Logistic Details, small rider lines,
 * the delivery confirmation and room for the driver's and customer's signatures. On 80mm the
 * details sit as "Label : value" and the signatures side by side; on 58mm each label sits above its
 * value and the signatures one under the other. Anything not on record is a line to fill by hand.
 */
export function buildFormDeliveryNote(note: MobileDeliveryNote, paperWidth: 58 | 80): Uint8Array {
  const width = LINE_WIDTH[paperWidth];
  const wide = paperWidth === 80;
  const w = new EscPosWriter(width);
  const logistics = note.logistics ?? {};
  const heavy = () => w.text("=".repeat(width));
  const heading = (title: string) => w.bold(true).text(title.toUpperCase()).bold(false);
  // A detail: "Label            : value" on 80mm; label then indented value on 58mm.
  const detail = (label: string, value: string | null | undefined) => {
    if (wide) {
      const pad = 18;
      const lines = value ? wrapText(value, width - pad - 2) : ["_".repeat(width - pad - 2)];
      lines.forEach((line, index) => w.text(`${index === 0 ? label.padEnd(pad) + ": " : " ".repeat(pad + 2)}${line}`));
    } else {
      w.text(`${label}:`);
      for (const line of value ? wrapText(value, width - 2) : ["_".repeat(width - 2)]) w.bold(true).text(`  ${line}`).bold(false);
    }
  };

  w.align("center").bold(true).big(true).text("DELIVERY NOTE").big(false).bold(false).align("left");
  w.feed(1);
  detail("Delivery Note No.", note.deliveryNoteNumber);
  detail("Date", formDate(note.dateLabel) ?? note.dateLabel);

  heavy();
  heading("Customer Details");
  detail("Customer Name", note.customerName ?? note.recipientName);
  detail("Customer Location", [note.deliveryAddress, note.town, note.country].filter(Boolean).join(", "));
  detail("Contact", logistics.customerPhone);
  if (logistics.customerPhone2) detail("Secondary Contact", logistics.customerPhone2);
  if (note.customerName && note.recipientName && note.recipientName !== note.customerName) detail("Received By", note.recipientName);

  // No. / Product / Qty, one row per product, then the total units shipped.
  const goods = note.goods ?? [];
  const noWidth = 4;
  const qtyWidth = wide ? 8 : 6;
  const productWidth = width - noWidth - qtyWidth;
  const tableRow = (no: string, product: string, qty: string) =>
    w.text(no.padEnd(noWidth) + product.padEnd(productWidth) + qty.padStart(qtyWidth));
  heavy();
  w.bold(true);
  tableRow("No.", "Product", "Qty");
  w.bold(false).divider();
  goods.forEach((good, index) => {
    const lines = wrapText(good.name, productWidth - 1);
    lines.forEach((line, lineIndex) => tableRow(lineIndex === 0 ? String(index + 1) : "", line, lineIndex === 0 ? toPrintable(good.quantity) : ""));
    if (good.detail) for (const line of wrapText(good.detail, productWidth - 1)) tableRow("", line, "");
  });
  const total = Math.round(goods.reduce((sum, good) => sum + (Number.parseFloat(good.quantity) || 0), 0) * 1000) / 1000;
  w.divider().bold(true);
  tableRow("", "Total".padStart(productWidth - 1), String(total));
  w.bold(false);

  heavy();
  heading("Logistic Details");
  detail("Delivery Mode", logistics.mode);
  detail("Vehicle No.", logistics.vehicleNo);
  detail("Driver Name", logistics.driverName);
  detail("Contact", logistics.contactPhone);
  if (logistics.contactPhone2) detail("Secondary Contact", logistics.contactPhone2);
  detail("Delivery Date", formDate(logistics.deliveryDate) ?? formDate(note.plannedDeliveryDate));
  detail("Time of Delivery", formTime(logistics.deliveryTime) ?? `${"_".repeat(wide ? 12 : 10)} AM / PM`);
  if (note.deliveryNotes) detail("Notes", note.deliveryNotes);
  if (note.isDelivered) w.align("right").bold(true).text("DELIVERED").bold(false).align("left");

  // Small rider lines: "Rider 1: name - phone - vehicle".
  const riders: DeliveryRiderDetails[] = note.riderName
    ? [{ name: note.riderName, phone: note.riderPhone, company: note.riderCompany, vehicleDescription: note.riderVehicleDescription }, ...(note.otherRiderDetails ?? [])]
    : [];
  if (riders.length > 0) {
    w.divider();
    riders.forEach((rider, index) => {
      w.wrapped(`${riders.length > 1 ? `Rider ${index + 1}` : "Rider"}: ${[rider.name, rider.phone, rider.vehicleDescription].filter(Boolean).join(" - ")}`);
    });
  }

  heavy();
  w.align("center");
  w.wrapped("We hereby confirm that the above items have been delivered to the customer at the stated location.");
  w.feed(3);
  if (wide) {
    // Side by side: two lines of 22 with 4 spaces between.
    const half = (width - 4) / 2;
    w.text(`${"_".repeat(half)}    ${"_".repeat(half)}`);
    const centred = (label: string) => label.padStart(Math.floor((half + label.length) / 2)).padEnd(half);
    w.bold(true).text(`${centred("Driver's Signature")}    ${centred("Customer's Signature")}`).bold(false);
  } else {
    w.text("_".repeat(width - 4)).bold(true).text("Driver's Signature").bold(false);
    w.feed(3);
    w.text("_".repeat(width - 4)).bold(true).text("Customer's Signature").bold(false);
  }
  w.feed(1);
  w.bold(true).text("Thank you for your business!").bold(false);
  return w.feed(4).cut().toBytes();
}

/** The receipt's text with the ESC/POS commands stripped — for the browser print sheet (iPhone
 * Safari has no Bluetooth access), so that copy is laid out by exactly the same code as the
 * thermal one. Knows only the commands EscPosWriter emits. */
export function escposToText(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    if (b === ESC) {
      const cmd = bytes[i + 1];
      if (cmd === 0x40) i += 1; // ESC @ reset
      else if (cmd === 0x64) {
        out += "\n".repeat(bytes[i + 2] ?? 0); // ESC d n feed
        i += 2;
      } else i += 2; // ESC a n align, ESC E n bold
    } else if (b === GS) {
      i += bytes[i + 1] === 0x56 ? 3 : 2; // GS V B n cut, GS ! n size
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out.replace(/\n+$/, "\n");
}
