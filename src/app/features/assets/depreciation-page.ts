import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { toUserError } from '../../core/errors/user-error';
import { requestState } from '../../core/http/request-state';
import { SessionStore } from '../../core/session/session.store';
import { AlcoFormField } from '../../shared/forms/form-field';
import { AlcoInput } from '../../shared/forms/input';
import { AlcoAmountPipe } from '../../shared/pipes/amount.pipe';
import { AlcoButton } from '../../shared/ui/button/button';
import { AlcoCard } from '../../shared/ui/card/card';
import { AlcoPageHeader } from '../../shared/ui/page-header/page-header';
import { AlcoToastService } from '../../shared/ui/toast/toast.service';
import { localToday } from '../../shared/utils/dates';
import { sumDecimals } from '../../shared/utils/decimal';
import { ASSET_ERRORS, refusalText } from './assets-presentation';
import { AssetsApi } from './data-access/assets-api';
import { PostedDepreciation, YearDepreciation } from './data-access/assets-models';
import { referencePlaces } from '../currencies/reference-places';

const STATUS: Readonly<Record<YearDepreciation['status'], string>> = {
  planned: 'À créer',
  draft: 'Brouillon',
  validated: 'Validée',
};

/**
 * Amortissements (note backend 0076): the year's depreciation of every asset, drafted at its
 * commissioning; « Valider les dotations de 2026 » validates them all at the year's end.
 */
@Component({
  selector: 'alco-depreciation-page',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    AlcoAmountPipe,
    AlcoButton,
    AlcoCard,
    AlcoFormField,
    AlcoInput,
    AlcoPageHeader,
  ],
  templateUrl: './depreciation-page.html',
  styleUrl: './depreciation-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DepreciationPage {
  private readonly api = inject(AssetsApi);
  private readonly toast = inject(AlcoToastService);
  private readonly session = inject(SessionStore);

  protected readonly places = referencePlaces();
  protected readonly canPost = computed(
    () => this.session.can('assets.depreciate') && this.session.can('assets.account'),
  );
  protected readonly year = new FormControl(Number(localToday().slice(0, 4)), {
    nonNullable: true,
    validators: [Validators.required, Validators.min(1900), Validators.max(2999)],
  });
  protected readonly chosen = signal(this.year.value);
  protected readonly posting = signal(false);
  protected readonly result = signal<PostedDepreciation | null>(null);
  protected readonly rows = requestState(() => this.api.depreciationYear(this.year.value));
  protected readonly total = computed(() =>
    sumDecimals((this.rows.value() ?? []).map((row) => row.amount)),
  );
  protected readonly toValidate = computed(
    () => (this.rows.value() ?? []).filter((row) => row.status !== 'validated').length,
  );

  constructor() {
    this.year.valueChanges.pipe(takeUntilDestroyed()).subscribe((year) => {
      this.result.set(null);
      if (this.year.valid) {
        this.chosen.set(year);
        this.rows.reload();
      }
    });
  }

  protected status(row: YearDepreciation): string {
    return STATUS[row.status];
  }

  protected refusal(code: string): string {
    return refusalText(code);
  }

  protected async validate(): Promise<void> {
    if (this.posting() || this.year.invalid) {
      return;
    }
    this.posting.set(true);
    try {
      const result = await firstValueFrom(this.api.postDue(`${this.year.value}-12-31`));
      this.result.set(result);
      if (result.failures.length === 0) {
        this.toast.success(
          result.posted === 0
            ? 'Aucune dotation à valider.'
            : `${result.posted} dotation${result.posted > 1 ? 's' : ''} validée${result.posted > 1 ? 's' : ''}.`,
        );
      }
    } catch (failure) {
      const error = toUserError(failure, ASSET_ERRORS);
      this.toast.error(`${error.title} ${error.message}`);
    } finally {
      this.posting.set(false);
      this.rows.reload();
    }
  }
}
