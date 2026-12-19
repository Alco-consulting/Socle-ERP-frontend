import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';

import { toUserError } from '../../../core/errors/user-error';
import { requestState } from '../../../core/http/request-state';
import { APP_ROOT } from '../../../core/navigation/applications';
import { SessionStore } from '../../../core/session/session.store';
import { AlcoDate } from '../../../shared/pipes/date.pipe';
import { AlcoInput } from '../../../shared/forms/input';
import { AlcoAmountPipe } from '../../../shared/pipes/amount.pipe';
import { AlcoButton } from '../../../shared/ui/button/button';
import { AlcoConfirmService } from '../../../shared/ui/confirm-dialog/confirm-dialog';
import { AlcoErrorState } from '../../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../../shared/ui/loading/loading';
import { AlcoToastService } from '../../../shared/ui/toast/toast.service';
import { localToday } from '../../../shared/utils/dates';
import { isZeroDecimal, subtractDecimals } from '../../../shared/utils/decimal';
import { PartnersApi } from '../../partners/data-access/partners-api';
import { RevaluationApi } from '../data-access/revaluation-api';

/** The last day of the month before ``today``: the usual closing day. */
export function lastMonthEnd(today: string): string {
  const [year, month] = today.split('-').map(Number);
  const end = new Date(year, month - 1, 0);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;
}

const ERRORS = {
  accounting_revaluation_exists: {
    title: 'Cette date est déjà réévaluée.',
    message: 'Les écarts de conversion de ce jour sont déjà comptabilisés.',
  },
  accounting_revaluation_account_missing: {
    title: 'Un compte de la réévaluation manque au plan comptable.',
    message: 'Il faut un compte en 478, 479, 194, 697 et 797, puis recommencer.',
  },
  accounting_exchange_journal_missing: {
    title: 'Aucun journal d’opérations diverses actif.',
    message: 'Les écarts y sont passés : créez ou réactivez ce journal.',
  },
  exchange_rate_not_found: {
    title: 'Une devise n’a aucun taux à cette date.',
    message: 'Saisissez son taux dans Comptabilité › Devises, puis recommencer.',
  },
};

/**
 * Comptabilité › Analyse › Réévaluation des devises (note backend 0070), as Odoo's: the
 * receivables and payables still open in a currency at the closing rate, their latent gain or
 * loss; « Comptabiliser » posts the differences (478 / 479), their reversal the next day and
 * the provision for the latent loss. Every figure is the server's.
 */
@Component({
  selector: 'alco-revaluation-page',
  imports: [
    AlcoDate,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    AlcoAmountPipe,
    AlcoButton,
    AlcoErrorState,
    AlcoInput,
    AlcoLoading,
  ],
  templateUrl: './revaluation-page.html',
  styleUrl: './revaluation-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevaluationPage {
  private readonly api = inject(RevaluationApi);
  private readonly partners = inject(PartnersApi);
  private readonly confirm = inject(AlcoConfirmService);
  private readonly toast = inject(AlcoToastService);
  private readonly session = inject(SessionStore);

  protected readonly entriesUrl = `${APP_ROOT}/comptabilite/ecritures`;
  protected readonly date = new FormControl(lastMonthEnd(localToday()), { nonNullable: true });
  private readonly day = toSignal(this.date.valueChanges, { initialValue: this.date.value });

  private readonly currencies = toSignal(
    this.partners.currencies().pipe(
      map((page) => page.results),
      catchError(() => of([])),
    ),
    { initialValue: [] },
  );
  protected readonly currency = computed(() => this.session.activeCompany()?.currency ?? 'GNF');
  protected readonly places = computed(
    () => this.currencies().find((item) => item.code === this.currency())?.decimal_places ?? 0,
  );
  protected placesOf(code: string): number {
    return this.currencies().find((item) => item.code === code)?.decimal_places ?? 2;
  }

  protected readonly preview = requestState(() => this.api.preview(untracked(this.day)), {
    immediate: false,
  });
  protected readonly failure = computed(() => {
    const error = this.preview.error();
    return error ? toUserError(error, ERRORS) : null;
  });
  protected readonly canPost = computed(() => this.session.can('accounting.validate'));
  protected readonly posting = signal(false);
  /** The provision the post brings to: the latent loss. */
  protected readonly provisionMove = computed(() => {
    const found = this.preview.value();
    return found ? subtractDecimals(found.latent_loss, found.provision_before) : '0';
  });
  protected readonly nothing = computed(() => {
    const found = this.preview.value();
    return (
      !!found &&
      found.lines.every((line) =>
        isZeroDecimal(subtractDecimals(line.revalued, line.historical)),
      ) &&
      isZeroDecimal(this.provisionMove())
    );
  });

  constructor() {
    effect(() => {
      if (this.day()) {
        untracked(() => this.preview.reload());
      }
    });
  }

  protected isGain(value: string): boolean {
    return !value.startsWith('-') && !isZeroDecimal(value);
  }

  protected isZero(value: string): boolean {
    return isZeroDecimal(value);
  }

  protected async post(): Promise<void> {
    const found = this.preview.value();
    if (!found || this.posting()) {
      return;
    }
    const agreed = await this.confirm.confirm({
      title: 'Comptabiliser la réévaluation ?',
      message:
        'Les écarts de conversion sont passés au ' +
        `${found.date.split('-').reverse().join('/')} en 478 / 479 et contre-passés le lendemain ; ` +
        'la provision pour perte de change est ajustée.',
      confirmLabel: 'Comptabiliser',
    });
    if (!agreed) {
      return;
    }
    this.posting.set(true);
    try {
      const result = await firstValueFrom(this.api.post(found.date));
      this.toast.success(
        result.entries.length
          ? `Réévaluation comptabilisée : ${result.entries.map((entry) => entry.entry_number).join(', ')}.`
          : 'Rien à comptabiliser à cette date.',
      );
      this.preview.reload();
    } catch (failure) {
      const error = toUserError(failure, ERRORS);
      this.toast.error(`${error.title} ${error.message}`);
    } finally {
      this.posting.set(false);
    }
  }
}
