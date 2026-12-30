/**
 * The same two warnings DESKTOP shows (its shared/lib/grace-period.ts and shared/lib/balance-reminder.ts,
 * copied — keep in sync by hand): a payment overdue (30-day grace, then a MONTHLY business is locked),
 * and a prepaid balance that won't cover the next payment.
 */

export const GRACE_PERIOD_DAYS = 30;
export const BALANCE_REMINDER_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type BillingStatus = {
  licenseStatus: string;
  subscriptionType: string | null;
  nextDueDate: string | null;
  walletBalanceCents: number | null;
  pricePerPeriodCents: number | null;
};

export type GraceStatus =
  | { state: "current" }
  | { state: "grace"; daysRemaining: number; hardLock: boolean }
  | { state: "expired"; hardLock: boolean };

export function computeGraceStatus(billing: BillingStatus | null | undefined, now: Date = new Date()): GraceStatus {
  if (!billing || billing.licenseStatus === "trial" || !billing.nextDueDate) return { state: "current" };
  const msPastDue = now.getTime() - new Date(billing.nextDueDate).getTime();
  if (msPastDue <= 0) return { state: "current" };
  const hardLock = billing.subscriptionType === "monthly";
  const daysRemaining = GRACE_PERIOD_DAYS - Math.floor(msPastDue / MS_PER_DAY);
  return daysRemaining > 0 ? { state: "grace", daysRemaining, hardLock } : { state: "expired", hardLock };
}

export type BalanceReminder = { dueDate: string; daysUntilDue: number; balanceCents: number; priceCents: number; shortByCents: number };

/** A payment due within BALANCE_REMINDER_DAYS that the prepaid balance doesn't cover — see DESKTOP's
 * balance-reminder.ts. No balance = reminded of the whole payment. */
export function computeBalanceReminder(billing: BillingStatus | null | undefined, now: Date = new Date()): BalanceReminder | null {
  if (!billing || billing.licenseStatus === "trial" || !billing.nextDueDate) return null;
  const balance = Math.max(billing.walletBalanceCents ?? 0, 0);
  const price = billing.pricePerPeriodCents;
  if (!price || price <= 0 || balance >= price) return null;
  const msUntilDue = new Date(billing.nextDueDate).getTime() - now.getTime();
  if (msUntilDue <= 0) return null;
  const daysUntilDue = Math.ceil(msUntilDue / MS_PER_DAY);
  if (daysUntilDue > BALANCE_REMINDER_DAYS) return null;
  return { dueDate: billing.nextDueDate, daysUntilDue, balanceCents: balance, priceCents: price, shortByCents: price - balance };
}

function dueIn(reminder: BalanceReminder): string {
  return `in ${reminder.daysUntilDue} day${reminder.daysUntilDue === 1 ? "" : "s"}`;
}

/** The reminder as every employee sees it (login screen, in-app notice): NEVER an amount, since
 * staff must not learn what the business pays Blue Ledger; the figures are on Payments only. */
export function paymentDueReminderText(reminder: BalanceReminder, monthly: boolean): string {
  return `Your ${monthly ? "monthly subscription" : "yearly maintenance fee"} is due ${dueIn(reminder)}. Please pay to avoid any inconvenience.`;
}

/** The reminder with its amounts, for the Payments page only; `money` formats cents with the currency. */
export function paymentDueReminderDetail(reminder: BalanceReminder, money: (cents: number) => string): string {
  const when = dueIn(reminder);
  return reminder.balanceCents > 0
    ? `Your balance won't cover the ${money(reminder.priceCents)} payment due ${when}. Top up at least ${money(reminder.shortByCents)}.`
    : `Your Blue Ledger payment of ${money(reminder.priceCents)} is due ${when}. Please pay to avoid any inconvenience.`;
}
