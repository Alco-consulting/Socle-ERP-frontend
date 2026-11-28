import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { clearCookie, httpMock, provideHttpTesting, setCookie } from '../../../core/http/testing';
import { SessionStore } from '../../../core/session/session.store';
import { openTestSession } from '../../../core/session/testing';
import { AlcoConfirmService } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { Revaluation } from '../data-access/revaluation-api';
import { RevaluationPage, lastMonthEnd } from './revaluation-page';

const URL = '/api/v1/accounting/exchange-revaluation/';
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const PREVIEW: Revaluation = {
  date: '2026-10-31',
  lines: [
    {
      line: 'l-1',
      entry: 'e-1',
      entry_number: 'VT-2026-000004',
      entry_date: '2026-10-02',
      account: '411100',
      partner: 'Client Recette 01',
      currency: 'USD',
      open_foreign: '1000.000000',
      historical: '8600000.000000',
      rate: '8500.000000000000',
      rate_date: '2026-10-31',
      revalued: '8500000.000000',
      effect: '-100000.000000',
    },
  ],
  missing: [],
  latent_gain: '0.000000',
  latent_loss: '100000.000000',
  provision_before: '0.000000',
};

describe('lastMonthEnd', () => {
  it('the last day of the month before', () => {
    expect(lastMonthEnd('2026-11-28')).toBe('2026-10-31');
    expect(lastMonthEnd('2026-03-05')).toBe('2026-02-28');
    expect(lastMonthEnd('2026-01-10')).toBe('2025-12-31');
  });
});

describe('RevaluationPage (Analyse › Réévaluation des devises, note backend 0070)', () => {
  beforeEach(() => {
    setCookie('XSRF-TOKEN', 'tok');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 28, 10));
  });
  afterEach(() => {
    httpMock().verify();
    vi.useRealTimers();
    clearCookie('XSRF-TOKEN');
  });

  async function open(permissions = ['accounting.read', 'accounting.validate']) {
    TestBed.configureTestingModule({
      providers: [
        ...provideHttpTesting(),
        provideRouter([
          { path: 'reevaluation', component: RevaluationPage },
          { path: '**', children: [] },
        ]),
      ],
    });
    openTestSession(TestBed.inject(SessionStore), { permissions });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/reevaluation');
    const element = harness.routeNativeElement as HTMLElement;
    const stable = async () => {
      await settle();
      await harness.fixture.whenStable();
    };
    httpMock()
      .expectOne((req) => req.url === '/api/v1/currencies/')
      .flush({
        count: 2,
        next: null,
        previous: null,
        results: [
          { code: 'GNF', name: 'Franc guinéen', decimal_places: 0, status: 'active' },
          { code: 'USD', name: 'Dollar', decimal_places: 2, status: 'active' },
        ],
      });
    return { element, stable };
  }

  it('the last month end by default: each open line, its latent loss, the provision', async () => {
    const { element, stable } = await open();
    const request = httpMock().expectOne((req) => req.url === URL);
    expect(request.request.params.get('date')).toBe('2026-10-31');
    request.flush(PREVIEW);
    await stable();

    const row = element.querySelector('tbody tr')!;
    expect(text(row)).toContain('VT-2026-000004');
    expect(text(row)).toContain('1 000,00 USD');
    expect(text(row.querySelector('.loss'))).toBe('-100 000');
    const figures = Array.from(element.querySelectorAll('.figures div')).map((item) => [
      text(item.querySelector('dt')),
      text(item.querySelector('dd')),
    ]);
    expect(figures).toContainEqual(['Dotation (697)', '100 000']);
  });

  it('« Comptabiliser » asks first, posts the date, then reads it again', async () => {
    const { element, stable } = await open();
    httpMock()
      .expectOne((req) => req.url === URL)
      .flush(PREVIEW);
    await stable();
    vi.spyOn(TestBed.inject(AlcoConfirmService), 'confirm').mockResolvedValue(true);

    Array.from(element.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => text(button) === 'Comptabiliser')!
      .click();
    await stable();
    const posted = httpMock().expectOne(`${URL}post/`);
    expect(posted.request.body).toEqual({ date: '2026-10-31' });
    posted.flush({
      revaluation: PREVIEW,
      entries: [
        {
          public_id: 'e-2',
          entry_number: 'OD-2026-000010',
          entry_date: '2026-10-31',
          description: '',
        },
      ],
    });
    await stable();
    httpMock()
      .expectOne((req) => req.url === URL)
      .flush({ ...PREVIEW, lines: [] });
    await stable();
    expect(text(element)).toContain('Aucune créance ni dette ouverte en devise');
  });

  it('read only: no « Comptabiliser »', async () => {
    const { element, stable } = await open(['accounting.read']);
    httpMock()
      .expectOne((req) => req.url === URL)
      .flush(PREVIEW);
    await stable();

    expect(
      Array.from(element.querySelectorAll('button')).some(
        (button) => text(button) === 'Comptabiliser',
      ),
    ).toBe(false);
  });
});
