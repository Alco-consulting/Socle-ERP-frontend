import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { clearCookie, httpMock, provideHttpTesting, setCookie } from '../../../core/http/testing';
import { SessionStore } from '../../../core/session/session.store';
import { TEST_COMPANY, openTestSession } from '../../../core/session/testing';
import { CashFlowPage } from './cash-flow-page';

const URL = '/api/v1/reporting/cash-flow/';
const scope = (code: string) => ({
  fiscal_year: { public_id: `fy-${code}`, code },
  period: null,
  date_from: `${code}-01-01`,
  date_to: `${code}-12-31`,
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('CashFlowPage (Analyse › Tableau des flux de trésorerie, note backend 0073)', () => {
  beforeEach(() => {
    setCookie('XSRF-TOKEN', 'tok');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 22, 10));
  });
  afterEach(() => {
    httpMock().verify();
    vi.useRealTimers();
    clearCookie('XSRF-TOKEN');
  });

  it('the year by default: the rubrics, the previous year beside', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideHttpTesting(),
        provideRouter([
          { path: 'flux', component: CashFlowPage },
          { path: '**', children: [] },
        ]),
      ],
    });
    openTestSession(TestBed.inject(SessionStore), {
      permissions: ['reporting.read_financial_statements'],
      companies: [{ ...TEST_COMPANY, currency: 'GNF' }],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/flux');
    const element = harness.routeNativeElement as HTMLElement;
    httpMock()
      .expectOne((req) => req.url === '/api/v1/currencies/')
      .flush({
        count: 1,
        next: null,
        previous: null,
        results: [{ code: 'GNF', name: 'Franc guinéen', decimal_places: 0, status: 'active' }],
      });
    const request = httpMock().expectOne((req) => req.url === URL);
    expect(request.request.params.get('date_from')).toBe('2026-01-01');
    expect(request.request.params.get('date_to')).toBe('2026-12-31');
    request.flush({
      scope: scope('2026'),
      previous_scope: scope('2025'),
      lines: [
        {
          kind: 'opening',
          code: 'ZA',
          name: 'Trésorerie nette au début de l’exercice',
          amount: '0.000000',
          previous: '0.000000',
        },
        {
          kind: 'heading',
          code: '',
          name: 'Flux de trésorerie provenant des activités opérationnelles',
          amount: null,
          previous: null,
        },
        {
          kind: 'line',
          code: 'FA',
          name: 'Capacité d’autofinancement globale (CAFG)',
          amount: '300000.000000',
          previous: '0.000000',
        },
        {
          kind: 'total',
          code: 'ZH',
          name: 'Trésorerie nette à la fin de l’exercice (H = G + A)',
          amount: '1300000.000000',
          previous: '0.000000',
        },
      ],
      treasury: '1300000.000000',
      unclassified: [],
      warnings: [],
    });
    await settle();
    await harness.fixture.whenStable();

    expect(text(element.querySelector('h1'))).toBe('Tableau des flux de trésorerie');
    const heads = Array.from(element.querySelectorAll('thead th')).map(text);
    expect(heads).toEqual(['Réf.', 'Libellé', '2026', '2025']);
    const rows = Array.from(element.querySelectorAll('tbody tr'));
    expect(text(rows[1])).toBe('Flux de trésorerie provenant des activités opérationnelles');
    const cells = Array.from(rows[2].querySelectorAll('td')).map(text);
    expect(cells.slice(0, 2)).toEqual(['FA', 'Capacité d’autofinancement globale (CAFG)']);
    expect(rows[3].classList.contains('total')).toBe(true);
  });
});
