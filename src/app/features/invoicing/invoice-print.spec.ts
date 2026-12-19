import { formatDecimal } from '../../shared/utils/decimal';
import { Company } from '../settings/data-access/settings-api';
import { Invoice } from './data-access/invoicing-models';
import { fillPage } from './invoice-print';

const invoice = {
  public_id: 'f1',
  kind: 'customer_invoice',
  status: 'posted',
  number: 'FV-2026-0001',
  partner: {
    public_id: 'p1',
    code: 'CLI-001',
    name: '<b>ATLANTIQUE SHIPPING</b>',
    address: 'Port autonome',
    city: 'Conakry',
    country: 'GN',
    phone: '',
  },
  invoice_date: '2026-12-19',
  journal: { public_id: 'j1', code: 'VEN', name: 'Ventes' },
  currency: 'GNF',
  reference: 'OP-1 — DOS-1',
  origin: null,
  amount_untaxed: '30020000',
  amount_tax: '5400000',
  amount_total: '35420000',
  payment_state: 'partial',
  amount_residual: '20000000',
  lines: [
    {
      sequence: 1,
      display_type: 'product',
      product: { public_id: 'pr1', code: 'PRESTATIONS', name: 'Prestations facturées' },
      description: 'Brigade Mobile',
      quantity: '1.00',
      unit: { public_id: 'u1', name: 'Unités', category: 'unit', factor: '1' },
      unit_price: '20000',
      tax: { public_id: 't1', code: 'EXO', name: 'Exonéré de TVA', rate: '0' },
      amount_untaxed: '20000',
      account: null,
    },
  ],
  taxes: [
    {
      sequence: 1,
      tax: { public_id: 't2', code: 'TVA18', name: 'TVA 18 %', rate: '18' },
      rate: '18',
      base: '30000000',
      amount: '5400000',
      account: null,
    },
  ],
  entry: null,
  cancellation_entry: null,
  cancellation_reason: '',
  settlements: [],
  created_at: '',
  updated_at: '',
  posted_at: null,
  cancelled_at: null,
} as unknown as Invoice;

const company = {
  public_id: 'c1',
  legal_name: 'SOCIÉTÉ TEST SARL',
  trade_name: '',
  country: 'GN',
  tax_identifier: '123456789',
  registration_number: 'GN.TCC.2020.B.1',
  address: 'Kaloum',
  city: 'Conakry',
  phone: '',
  email: '',
  primary_color: '#123456',
  logo: null,
} as unknown as Company;

const printed = (overrides: Partial<Invoice> = {}) => {
  const page = document.implementation.createHTMLDocument('');
  fillPage(
    page,
    { ...invoice, ...overrides },
    { kindLabel: 'Facture client', places: 0, company, companyName: '' },
    'http://localhost/',
  );
  return page;
};

describe('Invoice printed page', () => {
  it('shows the company, the partner, the lines and the totals', () => {
    const text = printed().body.textContent ?? '';
    expect(text).toContain('FV-2026-0001');
    expect(text).toContain('SOCIÉTÉ TEST SARL');
    expect(text).toContain('NIF 123456789 · RCCM GN.TCC.2020.B.1');
    expect(text).toContain('Brigade Mobile');
    expect(text).toContain(`${formatDecimal('35420000', 0)} GNF`);
    expect(text).toContain('Montant dû');
  });

  it('sets every text as text, never as markup', () => {
    const page = printed();
    expect(page.querySelector('.partner b')).toBeNull();
    expect(page.querySelector('.partner-name')?.textContent).toBe('<b>ATLANTIQUE SHIPPING</b>');
  });

  it('says a cancelled document is cancelled', () => {
    expect(printed({ status: 'cancelled' }).body.textContent).toContain('Document annulé');
  });
});
