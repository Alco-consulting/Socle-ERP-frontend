import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';

import { ErrorCatalog, toUserError } from '../../../core/errors/user-error';
import { requestState } from '../../../core/http/request-state';
import { APP_ROOT } from '../../../core/navigation/applications';
import { SessionStore } from '../../../core/session/session.store';
import { AlcoAmountPipe } from '../../../shared/pipes/amount.pipe';
import { AlcoErrorState } from '../../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../../shared/ui/loading/loading';
import { localToday } from '../../../shared/utils/dates';
import { PartnersApi } from '../../partners/data-access/partners-api';
import { warningText } from '../balance/balance-presentation';
import { ReportingApi } from '../data-access/reporting-api';
import { CashFlow } from '../data-access/reporting-models';
import {
  AlcoReportPeriod,
  Period,
  PeriodChoice,
  periodFromUrl,
  periodParams,
} from '../report-period/report-period';

const ACCOUNTING = `${APP_ROOT}/comptabilite`;

/** Reporting's errors of the cash flow statement, by code. */
export const CASH_FLOW_ERRORS: ErrorCatalog = {
  reporting_scope_required: {
    title: 'Choisissez une période.',
    message: 'Le tableau des flux se lit sur une période d’un exercice.',
  },
  reporting_scope_invalid: {
    title: 'Ces dates ne conviennent pas au tableau des flux.',
    message: 'La période doit tenir dans un exercice.',
  },
  reporting_cash_flow_unavailable: {
    title: 'Pas de tableau des flux pour cette société.',
    message: 'Il suit le plan SYSCOHADA, que cette société n’utilise pas.',
  },
};

/**
 * Comptabilité › Analyse › Tableau des flux de trésorerie (note backend 0073): the rubrics of
 * SYSCOHADA, ZA to ZH, the previous fiscal year beside; the year by default. Every figure is
 * the server's.
 */
@Component({
  selector: 'alco-cash-flow-page',
  imports: [RouterLink, AlcoAmountPipe, AlcoErrorState, AlcoLoading, AlcoReportPeriod],
  templateUrl: './cash-flow-page.html',
  styleUrl: './cash-flow-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CashFlowPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly reporting = inject(ReportingApi);
  private readonly partners = inject(PartnersApi);
  protected readonly session = inject(SessionStore);

  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly dates = computed(() => periodFromUrl(this.params(), localToday(), 'annee'));
  protected readonly periodKind = computed(() => this.dates().kind);
  protected readonly anchor = computed(() => this.dates().anchor);
  protected readonly period = computed<Period>(() => this.dates().period);

  private readonly currencies = toSignal(
    this.partners.currencies().pipe(
      map((page) => page.results),
      catchError(() => of([])),
    ),
    { initialValue: [] },
  );
  protected readonly currency = computed(() => this.session.activeCompany()?.currency ?? '');
  protected readonly decimals = computed(
    () => this.currencies().find((item) => item.code === this.currency())?.decimal_places ?? 0,
  );

  protected readonly flows = requestState(() => this.load(), { immediate: false });
  protected readonly failure = computed(() => {
    const error = this.flows.error();
    return error ? toUserError(error, CASH_FLOW_ERRORS) : null;
  });
  private readonly warnings = computed(() => this.flows.value()?.warnings ?? []);
  protected readonly unposted = computed(() =>
    this.warnings().some((warning) => warning.code === 'unposted_entries'),
  );
  protected readonly notes = computed(() =>
    this.warnings()
      .map((warning) => warningText(warning))
      .filter((text): text is string => text !== null),
  );
  /** The closing treasury against the balance sheet's, when they differ. */
  protected readonly unbalanced = computed(() => {
    const details = this.warnings().find(
      (warning) => warning.code === 'cash_flow_unbalanced',
    )?.details;
    return details
      ? { flows: String(details['flows']), sheet: String(details['balance_sheet']) }
      : null;
  });
  protected readonly draftsUrl = `${ACCOUNTING}/ecritures`;
  protected readonly draftsQuery = computed(() => ({ etat: 'draft', au: this.period().to }));

  constructor() {
    effect(() => {
      this.period();
      untracked(() => this.flows.reload());
    });
  }

  protected choosePeriod(choice: PeriodChoice): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: periodParams(choice, this.anchor(), this.period(), 'annee'),
      queryParamsHandling: 'merge',
    });
  }

  private load(): Observable<CashFlow> {
    const period = untracked(this.period);
    return this.reporting.cashFlow(period.from, period.to);
  }
}
