import { Prisma } from '@prisma/client';

/**
 * Legacy EZHT print tags that had no equivalent in the new inventory documents,
 * ported with their OLD names so templates can use them as before:
 *
 * - customer: `{client_age}`, `{client_gender}`
 * - totals:   `{quantity_total}`, `{grand_total_amount}`, `{text_total_amount}`,
 *             `{tax_statement}` + the `{{#each tax_items}}` rows
 *             (`{tax_gst_name}`, `{tax_gst_tax}`)
 * - lines:    `{pack_size}`, `{item_cgst}`, `{item_sgst}`
 *
 * Sources: `Sales::view_template_receipt` / `view_invoice_pdf` and
 * `PdfTemplate::generate_pharmacy_item_bill_body` (ezhealthtrack). Every document
 * render ADDS these keys next to its existing ones — no existing tag is renamed
 * or re-valued. Money/quantity values follow the documents' existing format
 * (`toFixed(2)`, no currency symbol).
 */

type Num = Prisma.Decimal | number | string | null | undefined;

const D = (v: Num) => new Prisma.Decimal(v ?? 0);

/** Money/quantity in the documents' existing format (`1084.14`). */
const fixed2 = (v: Num) => D(v).toFixed(2);

/**
 * Legacy `formatNumberRound`: rounded to 2 decimals, printed without trailing
 * zeros (`762.71`, `25`, `9`, `2.5`).
 */
function roundPlain(v: Num): string {
  return D(v).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toString();
}

/** Business timezone used for "today" when computing ages. */
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/** Y/M/D of `date` as seen in `timeZone`. */
function zonedYmd(date: Date, timeZone: string): [number, number, number] {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return [get('year'), get('month'), get('day')];
}

/** Days in a (1-based) month. */
function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Calendar difference like PHP `DateTime::diff` (years, months, days), or
 * `null` when `from` is after `to`.
 */
function calendarDiff(
  from: [number, number, number],
  to: [number, number, number],
): { y: number; m: number; d: number } | null {
  let y = to[0] - from[0];
  let m = to[1] - from[1];
  let d = to[2] - from[2];
  if (d < 0) {
    m -= 1;
    const prevMonth = to[1] === 1 ? 12 : to[1] - 1;
    const prevYear = to[1] === 1 ? to[0] - 1 : to[0];
    d += daysInMonth(prevYear, prevMonth);
  }
  if (m < 0) {
    y -= 1;
    m += 12;
  }
  return y < 0 ? null : { y, m, d };
}

/**
 * `{client_age}` — port of `PatientPersonalInfo::calculateFormatedAge2($dob, true)`:
 * `"16 Year"`; months are added only up to 5 years (`"3 Year 2 Month"`); under a
 * month it is days (`"10 Day"`). Without a DOB the stored age is used (`"36"` →
 * `"36 Year"`); with neither it prints nothing, like the legacy walk-in.
 * @param dob customer date of birth (a calendar date)
 * @param age the stored free-text age (legacy-migrated customers)
 * @param now the print instant
 * @param timeZone business timezone for "today"
 */
export function legacyAge(
  dob: Date | null | undefined,
  age: string | null | undefined,
  now: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  if (dob && !Number.isNaN(dob.getTime())) {
    const diff = calendarDiff(
      [dob.getUTCFullYear(), dob.getUTCMonth() + 1, dob.getUTCDate()],
      zonedYmd(now, timeZone),
    );
    if (!diff) return '';
    let out = diff.y !== 0 ? `${diff.y} Year` : '';
    if (diff.m !== 0 && diff.y <= 5) out += ` ${diff.m} Month`;
    if (diff.d < 31 && diff.m === 0 && diff.y === 0) out = `${diff.d} Day`;
    return out.trim();
  }
  const stored = (age ?? '').trim();
  return /^\d+$/.test(stored) ? `${stored} Year` : stored;
}

/**
 * `{client_gender}` — port of `getGenderFormatForPDFReports`: the first letter
 * (`M`, `F`), `-` for "Other", and the legacy walk-in `--` when blank.
 */
export function legacyGender(gender: string | null | undefined): string {
  const g = (gender ?? '').trim();
  if (!g) return '--';
  if (g.toLowerCase() === 'other') return '-';
  return g.charAt(0).toUpperCase();
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

/** 0–99 in words. */
function twoDigits(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ');
}

/** Whole rupees in words, Indian grouping (Crore / Lakh / Thousand / Hundred). */
function rupeesInWords(n: number): string {
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (crore) parts.push(`${rupeesInWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred] ?? ''} Hundred`);
  if (rest) {
    if (hundred) parts.push('and');
    parts.push(twoDigits(rest));
  }
  return parts.join(' ');
}

/**
 * `{text_total_amount}` — port of `Sma::convertNumberToWords`: Indian grouping,
 * "and" after the hundreds, "… Only" (`1105.50` → `"One Thousand One Hundred and
 * Five and Fifty Paise Only"`). Differs from the legacy only where the legacy
 * was wrong: paise are read as a number (legacy `".Five Paise"`), no plural
 * "Thousands", no currency-symbol prefix (as the documents' money tags).
 */
export function amountInWords(value: Num): string {
  const amount = D(value)
    .abs()
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const rupees = amount.floor().toNumber();
  const paise = amount.sub(amount.floor()).mul(100).round().toNumber();
  const paiseWords = paise > 0 ? ` and ${twoDigits(paise)} Paise` : '';
  const sign = D(value).isNegative() && !amount.isZero() ? 'Minus ' : '';
  return `${sign}${rupeesInWords(rupees)}${paiseWords} Only`;
}

/** `{quantity_total}` — Σ line quantities as a plain number (`40`, `1.5`). */
export function quantityTotal(lines: Array<{ quantity: Num }>): string {
  return lines.reduce((s, l) => s.add(D(l.quantity)), D(0)).toString();
}

/**
 * `{grand_total_amount}` — legacy `total + product_tax` ("TOTAL AMOUNT"): the
 * taxable amount plus the line (product) tax, i.e. before order discount,
 * order tax, shipping and round-off.
 */
export function grandTotalAmount(doc: {
  subtotal: Num;
  totalTax: Num;
  orderTax: Num;
}): string {
  return fixed2(D(doc.subtotal).add(D(doc.totalTax).sub(D(doc.orderTax))));
}

/** A document line carrying the GST split. */
export interface GstLine {
  quantity: Num;
  netUnitPrice: Num;
  taxRate: Num;
  taxAmount: Num;
  cgst: Num;
  sgst: Num;
  igst: Num;
}

/** One `{{#each tax_items}}` row (a type alias, so it fits a render section). */
export type TaxItemRow = {
  tax_gst_name: string;
  tax_gst_tax: string;
};

/**
 * `{tax_statement}` and the `tax_items` rows, built the way the legacy loop did:
 * for each taxed line, a `"<r>% CGST"` / `"<r>% SGST"` bucket (r = half the
 * line's GST rate) and/or a `"<R>% IGST"` bucket (R = the full rate; the legacy
 * label wrongly printed the half rate), in first-seen order. The statement has
 * one clause per CGST rate: `GST: <taxable>*<r>%+<r>% =<sgst>SGST+<cgst>CGST`
 * (taxable = Σ qty × net unit price), joined by a space; IGST is not part of it.
 */
export function gstSummary(lines: GstLine[]): {
  tax_statement: string;
  tax_items: TaxItemRow[];
} {
  const tax = new Map<string, Prisma.Decimal>();
  const taxable = new Map<string, Prisma.Decimal>();
  const add = (map: Map<string, Prisma.Decimal>, key: string, v: Num) =>
    map.set(key, (map.get(key) ?? D(0)).add(D(v)));

  for (const l of lines) {
    if (!D(l.taxAmount).gt(0)) continue;
    const half = roundPlain(D(l.taxRate).div(2));
    const lineTaxable = D(l.quantity).mul(D(l.netUnitPrice));
    if (D(l.cgst).gt(0)) add(tax, `${half}% CGST`, l.cgst);
    if (D(l.sgst).gt(0)) add(tax, `${half}% SGST`, l.sgst);
    if (D(l.cgst).gt(0) || D(l.sgst).gt(0)) {
      add(taxable, `${half}% CGST`, lineTaxable);
    }
    if (D(l.igst).gt(0)) add(tax, `${roundPlain(l.taxRate)}% IGST`, l.igst);
  }

  const clauses: string[] = [];
  for (const [key, base] of taxable) {
    const rate = key.replace(' CGST', '');
    const cgst = tax.get(key) ?? D(0);
    const sgst = tax.get(key.replace('CGST', 'SGST')) ?? D(0);
    clauses.push(
      `GST: ${roundPlain(base)}*${rate}+${rate} =${roundPlain(sgst)}SGST+${roundPlain(cgst)}CGST`,
    );
  }
  return {
    tax_statement: clauses.join(' '),
    tax_items: [...tax].map(([name, amount]) => ({
      tax_gst_name: name,
      tax_gst_tax: fixed2(amount),
    })),
  };
}

/** A GST component cell: the amount, or `''` when zero (legacy `item_cgst`). */
function gstCell(amount: Num, lineTax: Num): string {
  return D(lineTax).gt(0) && D(amount).gt(0) ? fixed2(amount) : '';
}

/** `{pack_size}` — legacy `formatQuantity(pack_size)` (null → `0.00`). */
export function packSize(value: Num): string {
  return fixed2(value);
}

/** Per-line `{pack_size}`, `{item_cgst}`, `{item_sgst}` for a sale line. */
export function legacyLineTags(line: {
  packSize: Num;
  taxAmount: Num;
  cgst: Num;
  sgst: Num;
}): { pack_size: string; item_cgst: string; item_sgst: string } {
  return {
    pack_size: packSize(line.packSize),
    item_cgst: gstCell(line.cgst, line.taxAmount),
    item_sgst: gstCell(line.sgst, line.taxAmount),
  };
}

/** `{client_age}` + `{client_gender}` for a customer record (or none). */
export function legacyCustomerTags(
  customer: {
    dob?: Date | null;
    age?: string | null;
    gender?: string | null;
  } | null,
  now: Date = new Date(),
): { client_age: string; client_gender: string } {
  return {
    client_age: customer ? legacyAge(customer.dob, customer.age, now) : '',
    client_gender: legacyGender(customer?.gender),
  };
}
