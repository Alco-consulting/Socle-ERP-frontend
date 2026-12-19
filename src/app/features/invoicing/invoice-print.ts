import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

import { formatDecimal, trimDecimalZeros } from '../../shared/utils/decimal';
import { Company } from '../settings/data-access/settings-api';
import { Invoice } from './data-access/invoicing-models';

/** What the printed page needs besides the document. */
export interface PrintContext {
  readonly kindLabel: string;
  readonly places: number;
  /** The company's record; `null` if it could not be read (its name is then `companyName`). */
  readonly company: Company | null;
  readonly companyName: string;
}

const FRAME_CLASS = 'alco-print-frame';
const IMAGE_WAIT_MS = 3000;

/** An A4 page, the same in every application (its charter: the company's first colour). */
const STYLES = `
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 10.5pt/1.45 Arial, Helvetica, sans-serif; color: #1f2328; }
.head { display: flex; justify-content: space-between; gap: 24px; padding-bottom: 14px;
  border-bottom: 2px solid var(--charter); }
.logo { max-height: 64px; max-width: 200px; margin-bottom: 8px; display: block; }
.company-name { font-size: 14pt; font-weight: 700; }
.muted { color: #57606a; }
.doc { text-align: right; }
.kind { color: var(--charter); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.number { font-size: 18pt; font-weight: 700; margin: 2px 0 8px; }
.facts { margin-left: auto; border-collapse: collapse; }
.facts th { text-align: left; font-weight: 400; color: #57606a; padding: 1px 12px 1px 0; }
.facts td { text-align: right; padding: 1px 0; }
.partner { margin: 18px 0 18px auto; width: 50%; padding: 10px 12px; border: 1px solid #d0d7de; border-radius: 4px; }
.label { font-size: 8.5pt; color: #57606a; text-transform: uppercase; letter-spacing: .06em; }
.partner-name { font-weight: 700; font-size: 11.5pt; }
table.lines { width: 100%; border-collapse: collapse; }
.lines th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .04em; color: #57606a;
  border-bottom: 1.5px solid #1f2328; padding: 6px 6px; }
.lines td { border-bottom: 1px solid #d0d7de; padding: 6px 6px; vertical-align: top; }
.lines .num { text-align: right; white-space: nowrap; }
.lines .section td { font-weight: 700; background: #f6f8fa; }
.lines .note td { font-style: italic; color: #57606a; }
.description { color: #57606a; font-size: 9.5pt; }
table.totals { margin: 12px 0 0 auto; border-collapse: collapse; min-width: 45%; }
.totals th { text-align: left; font-weight: 400; padding: 4px 12px 4px 0; }
.totals td { text-align: right; padding: 4px 0; white-space: nowrap; }
.totals .total th, .totals .total td { font-weight: 700; font-size: 12pt; border-top: 1.5px solid #1f2328; padding-top: 6px; }
.totals .due th, .totals .due td { font-weight: 700; color: var(--charter); }
.cancelled { margin-top: 18px; padding: 8px 12px; border: 2px solid #cf222e; color: #cf222e; font-weight: 700;
  text-align: center; text-transform: uppercase; letter-spacing: .1em; }
.foot { margin-top: 28px; padding-top: 8px; border-top: 1px solid #d0d7de; font-size: 8.5pt; color: #57606a; text-align: center; }
`;

/** « Imprimer »: the document as a printed page, in a hidden frame, so that no menu of the screens or of the host is printed. */
@Injectable({ providedIn: 'root' })
export class InvoicePrintService {
  private readonly document = inject(DOCUMENT);

  async print(invoice: Invoice, context: PrintContext): Promise<void> {
    this.document.querySelectorAll(`iframe.${FRAME_CLASS}`).forEach((old) => old.remove());
    const frame = this.document.createElement('iframe');
    frame.className = FRAME_CLASS;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    this.document.body.appendChild(frame);
    const view = frame.contentWindow;
    const page = frame.contentDocument;
    if (!view || !page) {
      frame.remove();
      return;
    }
    page.open();
    page.write(
      '<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"></head><body></body></html>',
    );
    page.close();
    fillPage(page, invoice, context, this.document.baseURI);
    await imagesLoaded(page);
    view.addEventListener('afterprint', () => frame.remove(), { once: true });
    view.focus();
    view.print();
  }
}

/** The printed page, built node by node: every text is set as text, never as markup. */
export function fillPage(
  page: Document,
  invoice: Invoice,
  context: PrintContext,
  base: string,
): void {
  const { company, places } = context;
  const amount = (value: string | null | undefined) =>
    value ? `${formatDecimal(trimDecimalZeros(value, places), places)} ${invoice.currency}` : '';
  const node = (tag: string, className = '', text = ''): HTMLElement => {
    const element = page.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text) {
      element.textContent = text;
    }
    return element;
  };
  const lines = (parent: HTMLElement, items: readonly string[], className = '') => {
    for (const item of items.map((value) => value.trim()).filter(Boolean)) {
      parent.appendChild(node('div', className, item));
    }
  };
  const fact = (table: HTMLElement, label: string, value: string, className = '') => {
    if (!value) {
      return;
    }
    const row = node('tr', className);
    row.append(node('th', '', label), node('td', '', value));
    table.appendChild(row);
  };

  page.title = [context.kindLabel, invoice.number].filter(Boolean).join(' ');
  const style = node('style');
  style.textContent = STYLES;
  page.head.appendChild(style);
  page.documentElement.style.setProperty('--charter', company?.primary_color || '#1f2328');

  // The company and the document.
  const head = node('header', 'head');
  const issuer = node('div');
  if (company?.logo) {
    const logo = node('img', 'logo') as HTMLImageElement;
    logo.alt = '';
    logo.src = new URL(company.logo, base).href;
    issuer.appendChild(logo);
  }
  issuer.appendChild(
    node('div', 'company-name', company?.trade_name || company?.legal_name || context.companyName),
  );
  if (company) {
    if (company.trade_name && company.legal_name !== company.trade_name) {
      lines(issuer, [company.legal_name], 'muted');
    }
    lines(issuer, [...company.address.split('\n'), company.city], 'muted');
    lines(issuer, [[company.phone, company.email].filter(Boolean).join(' · ')], 'muted');
    lines(
      issuer,
      [
        [
          company.tax_identifier ? `NIF ${company.tax_identifier}` : '',
          company.registration_number ? `RCCM ${company.registration_number}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      ],
      'muted',
    );
  }
  const doc = node('div', 'doc');
  doc.append(
    node('div', 'kind', context.kindLabel),
    node('div', 'number', invoice.number || 'Brouillon'),
  );
  const facts = node('table', 'facts');
  fact(facts, 'Date', formatDay(invoice.invoice_date));
  fact(facts, 'Référence', invoice.reference);
  fact(facts, 'Devise', invoice.currency);
  doc.appendChild(facts);
  head.append(issuer, doc);
  page.body.appendChild(head);

  // The partner.
  const partner = node('section', 'partner');
  const customer = invoice.kind.startsWith('customer');
  partner.append(node('div', 'label', customer ? 'Client' : 'Fournisseur'));
  partner.appendChild(node('div', 'partner-name', invoice.partner.name));
  const country = invoice.partner.country ? countryName(invoice.partner.country) : '';
  lines(partner, [
    ...invoice.partner.address.split('\n'),
    invoice.partner.city,
    country,
    invoice.partner.phone,
  ]);
  page.body.appendChild(partner);

  // The lines.
  const table = node('table', 'lines');
  const header = node('tr');
  for (const [label, className] of [
    ['Désignation', ''],
    ['Quantité', 'num'],
    ['Unité', ''],
    ['Prix unitaire', 'num'],
    ['Taxe', ''],
    ['Montant HT', 'num'],
  ]) {
    header.appendChild(node('th', className, label));
  }
  const thead = node('thead');
  thead.appendChild(header);
  const tbody = node('tbody');
  for (const line of invoice.lines) {
    if (line.display_type !== 'product') {
      const row = node('tr', line.display_type);
      const cell = node('td', '', line.description);
      cell.setAttribute('colspan', '6');
      row.appendChild(cell);
      tbody.appendChild(row);
      continue;
    }
    const row = node('tr');
    const designation = node('td');
    designation.appendChild(node('div', '', line.product?.name || line.description));
    if (line.product && line.description && line.description !== line.product.name) {
      designation.appendChild(node('div', 'description', line.description));
    }
    row.append(
      designation,
      node('td', 'num', formatDecimal(trimDecimalZeros(line.quantity, 2), 2)),
      node('td', '', line.unit?.name ?? ''),
      node('td', 'num', formatDecimal(trimDecimalZeros(line.unit_price, places), places)),
      node('td', '', line.tax?.name ?? ''),
      node('td', 'num', amount(line.amount_untaxed)),
    );
    tbody.appendChild(row);
  }
  table.append(thead, tbody);
  page.body.appendChild(table);

  // The totals.
  const totals = node('table', 'totals');
  fact(totals, 'Montant hors taxes', amount(invoice.amount_untaxed));
  for (const tax of invoice.taxes) {
    fact(totals, tax.tax.name, amount(tax.amount));
  }
  fact(totals, 'Total', amount(invoice.amount_total), 'total');
  const due = invoice.amount_residual_currency ?? invoice.amount_residual;
  if (
    invoice.status === 'posted' &&
    invoice.payment_state &&
    invoice.payment_state !== 'not_paid'
  ) {
    fact(totals, 'Montant dû', amount(due), 'due');
  }
  page.body.appendChild(totals);

  if (invoice.status === 'cancelled') {
    page.body.appendChild(node('div', 'cancelled', 'Document annulé'));
  }
  if (company) {
    page.body.appendChild(
      node('div', 'foot', [company.legal_name, company.city].filter(Boolean).join(' — ')),
    );
  }
}

function formatDay(value: string): string {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['fr'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The logo must be on the page before the printer reads it. */
function imagesLoaded(page: Document): Promise<unknown> {
  const pending = Array.from(page.images).filter((image) => !image.complete);
  return Promise.race([
    Promise.all(
      pending.map(
        (image) =>
          new Promise((resolve) => {
            image.addEventListener('load', resolve, { once: true });
            image.addEventListener('error', resolve, { once: true });
          }),
      ),
    ),
    new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT_MS)),
  ]);
}
