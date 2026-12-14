import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { clearCookie, httpMock, provideHttpTesting, setCookie } from '../../core/http/testing';
import { SessionStore } from '../../core/session/session.store';
import { openTestSession } from '../../core/session/testing';
import { AlcoConfirmService } from '../../shared/ui/confirm-dialog/confirm-dialog';
import { AssetDetailPage } from './asset-detail';
import { AssetFormPage } from './asset-form';
import { AssetListPage } from './asset-list';
import { boardOf, durationText } from './assets-presentation';
import { AssetCategoryFormPage } from './category-form';
import { AssetCategoryListPage } from './category-list';
import { Asset, AssetCategory, DepreciationPlan } from './data-access/assets-models';
import { DisposeDialogService } from './dispose-dialog';

const BASE = '/api/v1/assets/';
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const page = (results: unknown[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
});
const ALL = [
  'assets.read',
  'assets.create',
  'assets.update',
  'assets.activate',
  'assets.depreciate',
  'assets.dispose',
  'assets.account',
  'assets.manage_categories',
];

const CATEGORY: AssetCategory = {
  public_id: 'c-1',
  code: 'TRA',
  name: 'Matériel de transport',
  status: 'active',
  journal: { public_id: 'j-1', code: 'OD' },
  asset_account: { public_id: 'a-1', code: '245100' },
  accumulated_depreciation_account: { public_id: 'a-2', code: '284500' },
  depreciation_expense_account: { public_id: 'a-3', code: '681300' },
  disposal_value_account: null,
  disposal_proceeds_account: null,
  default_method: 'linear',
  default_duration_months: 48,
  entry_period: 'year',
  non_depreciable_rate: '0.00',
};

function asset(extra: Partial<Asset> = {}): Asset {
  return {
    public_id: 'as-1',
    code: '',
    name: 'Camion',
    reference: '',
    category: { public_id: 'c-1', code: 'TRA', name: 'Matériel de transport' },
    asset_account: { public_id: 'a-1', code: '245100', name: 'Matériel de transport' },
    status: 'draft',
    acquisition_date: '2026-01-15',
    commissioning_date: null,
    disposal_date: null,
    currency: 'GNF',
    gross_value: '48000000.000000',
    residual_value: '0.000000',
    values: null,
    method: 'linear',
    duration_months: 48,
    prorata: 'daily',
    residual_rule: 'last_period',
    partner: null,
    reason: '',
    source_line: null,
    ...extra,
  };
}

function plan(statuses: readonly ('planned' | 'accounted')[]): DepreciationPlan {
  return {
    public_id: 'p-1',
    kind: 'accounting',
    version: 1,
    status: 'active',
    lines: statuses.map((status, index) => ({
      public_id: `l-${index + 1}`,
      sequence: index + 1,
      period_start: `2026-0${index + 1}-01`,
      period_end: `2026-0${index + 1}-28`,
      amount: '1000000.000000',
      cumulative: `${(index + 1) * 1000000}.000000`,
      net_value: `${48000000 - (index + 1) * 1000000}.000000`,
      status,
      accounting_entry: null,
    })),
  };
}

async function open(url: string, permissions = ALL) {
  TestBed.configureTestingModule({
    providers: [
      ...provideHttpTesting(),
      provideRouter([
        {
          path: 'actifs',
          children: [
            { path: '', component: AssetListPage },
            { path: 'nouvelle', component: AssetFormPage },
            { path: ':id', component: AssetDetailPage },
          ],
        },
        { path: 'modeles', component: AssetCategoryListPage },
        { path: 'modeles/:id', component: AssetCategoryFormPage },
      ]),
    ],
  });
  openTestSession(TestBed.inject(SessionStore), { permissions });
  setCookie('XSRF-TOKEN', 'tok');
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const element = harness.routeNativeElement as HTMLElement;
  const stable = async () => {
    await settle();
    await harness.fixture.whenStable();
  };
  const button = (label: string) =>
    Array.from(element.querySelectorAll<HTMLElement>('button, a')).find(
      (item) => item.textContent?.trim() === label,
    );
  httpMock()
    .match((req) => req.url === '/api/v1/currencies/')
    .forEach((req) => req.flush(page([{ code: 'GNF', decimal_places: 0 }])));
  return { element, stable, button };
}

describe('Immobilisations: words', () => {
  it('durations in years and months', () => {
    expect(durationText(48)).toBe('4 ans');
    expect(durationText(18)).toBe('1 an et 6 mois');
    expect(durationText(6)).toBe('6 mois');
  });

  it('a computed board by calendar year', () => {
    const month = (start: string, end: string, amount: string, cumulative: string) => ({
      period_start: start,
      period_end: end,
      amount,
      cumulative,
    });
    expect(
      boardOf(
        [
          month('2026-11-01', '2026-11-30', '100', '100'),
          month('2026-12-01', '2026-12-31', '100', '200'),
          month('2027-01-01', '2027-01-31', '100', '300'),
        ],
        '300',
      ),
    ).toEqual([
      { date: '2026-12-31', amount: '200', cumulative: '200', remaining: '100', entry: null },
      { date: '2027-01-31', amount: '100', cumulative: '300', remaining: '0', entry: null },
    ]);
  });
});

describe('Immobilisations', () => {
  afterEach(() => {
    httpMock().verify();
    clearCookie('XSRF-TOKEN');
  });

  it('the depreciation models, and the usual ones on demand', async () => {
    const { element, stable, button } = await open('/modeles');
    httpMock()
      .expectOne((req) => req.url === `${BASE}categories/`)
      .flush(page([]));
    await stable();
    expect(element.textContent).toContain('Aucun modèle pour l’instant.');

    button('Créer les modèles usuels')!.click();
    await stable();
    httpMock()
      .expectOne({ method: 'POST', url: `${BASE}categories/defaults/` })
      .flush({ created: [CATEGORY], existing: [] });
    await stable();
    httpMock()
      .expectOne((req) => req.url === `${BASE}categories/`)
      .flush(page([CATEGORY]));
    await stable();

    expect(element.textContent).toContain('Matériel de transport');
    expect(element.textContent).toContain('4 ans');
    expect(element.textContent).toContain('Par année');
  });

  it('a model as Odoo 20: by month, a share not depreciated, its assets (note backend 0078)', async () => {
    const { element, stable } = await open('/modeles/c-1');
    httpMock().expectOne(`${BASE}categories/c-1/`).flush(CATEGORY);
    httpMock()
      .match((req) => req.url === '/api/v1/accounting/journals/')
      .forEach((req) => req.flush(page([])));
    const assets = httpMock().expectOne((req) => req.url === BASE);
    expect(assets.request.params.get('category')).toBe('c-1');
    assets.flush({ ...page([asset()]), count: 3 });
    await stable();
    expect(element.textContent).toContain('Immobilisation(s)');
    const field = (name: string) =>
      element.querySelector<HTMLInputElement | HTMLSelectElement>(`[formcontrolname=${name}]`)!;
    expect(field('duration').value).toBe('4');

    field('period').value = 'month';
    field('period').dispatchEvent(new Event('change'));
    field('duration').value = '36';
    field('duration').dispatchEvent(new Event('input'));
    field('non_depreciable_rate').value = '10';
    field('non_depreciable_rate').dispatchEvent(new Event('input'));
    element.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await stable();

    const request = httpMock().expectOne({ method: 'PATCH', url: `${BASE}categories/c-1/` });
    expect(request.request.body).toMatchObject({
      name: 'Matériel de transport',
      default_duration_months: 36,
      entry_period: 'month',
      non_depreciable_rate: '10',
    });
    request.flush({ ...CATEGORY, entry_period: 'month', default_duration_months: 36 });
    await stable();
  });

  it('« Basé sur Taux »: the rate made a duration in years', async () => {
    const { element, stable } = await open('/modeles/c-1');
    httpMock().expectOne(`${BASE}categories/c-1/`).flush(CATEGORY);
    httpMock()
      .match((req) => req.url === '/api/v1/accounting/journals/')
      .forEach((req) => req.flush(page([])));
    httpMock()
      .expectOne((req) => req.url === BASE)
      .flush(page([]));
    await stable();
    const field = (name: string) =>
      element.querySelector<HTMLInputElement | HTMLSelectElement>(`[formcontrolname=${name}]`)!;

    field('basis').value = 'rate';
    field('basis').dispatchEvent(new Event('change'));
    await stable();
    field('rate').value = '20';
    field('rate').dispatchEvent(new Event('input'));
    element.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await stable();

    const request = httpMock().expectOne({ method: 'PATCH', url: `${BASE}categories/c-1/` });
    expect(request.request.body).toMatchObject({
      default_duration_months: 60,
      entry_period: 'year',
    });
    request.flush(CATEGORY);
    await stable();
  });

  it('the register as Odoo 20: values, asset account, model, status', async () => {
    const { element, stable } = await open('/actifs');
    httpMock()
      .expectOne((req) => req.url === BASE)
      .flush(
        page([
          asset({
            status: 'in_service',
            code: 'TRA-000001',
            values: {
              gross_value: '48000000',
              residual_value: '0',
              accumulated_depreciation: '3000000',
              accumulated_impairment: '0',
              net_book_value: '45000000',
              fully_depreciated: false,
            },
          }),
        ]),
      );
    await stable();

    const text = element.textContent ?? '';
    expect(text).toContain('Camion');
    expect(text).toMatch(/45\s000\s000/);
    expect(text).toContain('245100 Matériel de transport');
    expect(text).toContain('En cours');
  });

  it('the assets of a supplier invoice (`?facture=`)', async () => {
    await open('/actifs?facture=e-9');
    const request = httpMock().expectOne((req) => req.url === BASE);
    expect(request.request.params.get('source_entry')).toBe('e-9');
    request.flush(page([]));
  });

  it('a new asset: its account proposes the model, the model its duration', async () => {
    const { element, stable } = await open('/actifs/nouvelle');
    httpMock()
      .expectOne((req) => req.url === `${BASE}categories/`)
      .flush(page([CATEGORY]));
    await stable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const field = (name: string) =>
      element.querySelector<HTMLInputElement | HTMLSelectElement>(`[formcontrolname=${name}]`)!;

    field('name').value = 'Camion';
    field('name').dispatchEvent(new Event('input'));
    const input = element.querySelector<HTMLInputElement>(
      'alco-autocomplete[formControlName="asset_account"] input',
    )!;
    input.value = '245';
    input.dispatchEvent(new Event('input'));
    await new Promise((resolve) => setTimeout(resolve, 300));
    httpMock()
      .expectOne((req) => req.url === '/api/v1/accounting/accounts/')
      .flush(page([{ public_id: 'a-1', code: '245100', name: 'Matériel de transport' }]));
    await stable();
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    await stable();
    httpMock()
      .expectOne(`${BASE}accounts/a-1/`)
      .flush({
        account: { public_id: 'a-1', code: '245100', name: 'Matériel de transport' },
        model: { public_id: 'c-1', code: 'TRA', name: 'Matériel de transport' },
        accumulated_depreciation_account: { public_id: 'a-2', code: '284500', name: '' },
        depreciation_expense_account: { public_id: 'a-3', code: '681300', name: '' },
      });
    await stable();
    expect(field('category').value).toBe('c-1');
    field('gross_value').value = '48 000 000';
    field('gross_value').dispatchEvent(new Event('input'));
    await stable();
    expect((field('duration_years') as HTMLInputElement).value).toBe('4');
    expect(element.textContent).toContain('Taux linéaire : 25 %');
    expect(element.textContent).toContain('Amortissement cumulé');
    // The section's accounts, shown read-only (in the inputs' values).
    const shown = Array.from(element.querySelectorAll<HTMLInputElement>('input[readonly]')).map(
      (input) => input.value,
    );
    expect(shown).toEqual(expect.arrayContaining(['284500', '681300']));
    field('commissioning_date').value = '2026-02-01';
    field('commissioning_date').dispatchEvent(new Event('input'));
    element.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await stable();

    const request = httpMock().expectOne({ method: 'POST', url: BASE });
    expect(request.request.body).not.toHaveProperty('residual_value');
    expect(request.request.body).toMatchObject({
      category: 'c-1',
      name: 'Camion',
      currency: 'GNF',
      gross_value: '48000000',
      asset_account: 'a-1',
      commissioning_date: '2026-02-01',
      duration_months: 48,
      partner: null,
    });
    request.flush(asset());
    await stable();
    expect(navigate).toHaveBeenCalled();
  });

  it('the sheet: the board, one entry a year, and the invoice line (note backend 0077)', async () => {
    const { element, stable } = await open('/actifs/as-1');
    httpMock()
      .expectOne(`${BASE}as-1/`)
      .flush(
        asset({
          status: 'in_service',
          duration_months: 60,
          source_line: {
            public_id: 'l-9',
            entry: 'e-9',
            entry_number: 'AC-2026-000004',
            entry_date: '2026-01-15',
            account: { public_id: 'a-1', code: '245100', name: 'Matériel de transport' },
            description: 'Camion',
            debit: '48000000.000000',
            credit: '0.000000',
          },
        }),
      );
    httpMock()
      .expectOne(`${BASE}as-1/schedule/`)
      .flush([
        {
          ...plan(['accounted']),
          depreciable_base: '40000000.000000',
          years: [
            {
              year: 2026,
              date: '2026-12-31',
              entry: { public_id: 'e-1', entry_number: 'OD-2026-000012', status: 'validated' },
              amount: '1733333.000000',
              cumulative: '1733333.000000',
              net_value: '38266667.000000',
            },
            {
              year: 2027,
              date: '2027-12-31',
              entry: { public_id: 'e-2', entry_number: '', status: 'draft' },
              amount: '8000000.000000',
              cumulative: '9733333.000000',
              net_value: '30266667.000000',
            },
          ],
        },
      ]);
    await stable();
    expect(element.textContent).toContain('Valeur non amortissable');

    const tabs = Array.from(element.querySelectorAll<HTMLElement>('[role=tab]'));
    tabs.find((tab) => tab.textContent?.includes('Tableau des amortissements'))!.click();
    await stable();
    const rows = Array.from(element.querySelectorAll('table.board tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ),
    );
    expect(rows[0][0]).toBe('31/12/2026');
    expect(rows[0][2]).toMatch(/1\s733\s333/);
    expect(rows[0][4]).toMatch(/38\s266\s667/);
    expect(rows[0][5]).toBe('OD-2026-000012');
    expect(rows[1][5]).toBe('Brouillon');

    tabs.find((tab) => tab.textContent?.includes('Factures fournisseurs'))!.click();
    await stable();
    expect(element.textContent).toContain('AC-2026-000004');
  });

  it('« Calcul des amortissements » of a draft: the board computed, nothing stored', async () => {
    const { element, stable, button } = await open('/actifs/as-1');
    httpMock()
      .expectOne(`${BASE}as-1/`)
      .flush(asset({ commissioning_date: '2026-12-01', gross_value: '1200.000000' }));
    httpMock().expectOne(`${BASE}as-1/schedule/`).flush([]);
    await stable();

    button('Calcul des amortissements')!.click();
    await stable();
    httpMock().expectOne(`${BASE}categories/c-1/`).flush(CATEGORY);
    await stable();
    const request = httpMock().expectOne({ method: 'POST', url: `${BASE}simulate/` });
    expect(request.request.body).toMatchObject({ base: '1200.000000', start: '2026-12-01' });
    request.flush([
      { period_start: '2026-12-01', period_end: '2026-12-31', amount: '25', cumulative: '25' },
      { period_start: '2027-01-01', period_end: '2027-01-31', amount: '25', cumulative: '50' },
    ]);
    await stable();

    const dates = Array.from(element.querySelectorAll('table.board tbody tr td:first-child'));
    expect(dates.map((cell) => cell.textContent?.trim())).toEqual(['31/12/2026', '31/01/2027']);
  });

  it('« Confirmer » a draft, after asking', async () => {
    const { stable, button } = await open('/actifs/as-1');
    httpMock().expectOne(`${BASE}as-1/`).flush(asset());
    httpMock().expectOne(`${BASE}as-1/schedule/`).flush([]);
    await stable();
    vi.spyOn(TestBed.inject(AlcoConfirmService), 'confirm').mockResolvedValue(true);

    button('Confirmer')!.click();
    await stable();
    httpMock()
      .expectOne({ method: 'POST', url: `${BASE}as-1/confirm/` })
      .flush(asset({ status: 'in_service', code: 'TRA-000001' }));
    await stable();
    httpMock()
      .expectOne(`${BASE}as-1/`)
      .flush(asset({ status: 'in_service', code: 'TRA-000001' }));
    httpMock()
      .expectOne(`${BASE}as-1/schedule/`)
      .flush([plan(['planned', 'planned'])]);
    await stable();

    expect(button('Confirmer')).toBeUndefined();
    expect(button('Vendre ou mettre au rebut')).toBeDefined();
  });

  it('a sale: one call, the server depreciates up to the date and posts', async () => {
    const { stable, button } = await open('/actifs/as-1');
    httpMock()
      .expectOne(`${BASE}as-1/`)
      .flush(asset({ status: 'in_service', code: 'TRA-000001' }));
    httpMock()
      .expectOne(`${BASE}as-1/schedule/`)
      .flush([plan(['accounted', 'planned', 'planned'])]);
    await stable();
    const disposal = {
      kind: 'sale' as const,
      disposal_date: '2026-02-15',
      reason: 'Vendu',
      proceeds: '40000000',
      proceeds_account: 'acc-411',
    };
    vi.spyOn(TestBed.inject(DisposeDialogService), 'ask').mockResolvedValue(disposal);

    button('Vendre ou mettre au rebut')!.click();
    await stable();
    const request = httpMock().expectOne({ method: 'POST', url: `${BASE}as-1/dispose/` });
    expect(request.request.body).toEqual(disposal);
    request.flush({ public_id: 'd-1' });
    await stable();
    httpMock()
      .expectOne(`${BASE}as-1/`)
      .flush(asset({ status: 'disposed' }));
    httpMock().expectOne(`${BASE}as-1/schedule/`).flush([]);
    await stable();
  });
});
