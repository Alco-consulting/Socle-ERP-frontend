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
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';

import { UserError, toUserError } from '../../core/errors/user-error';
import { requestState } from '../../core/http/request-state';
import { BreadcrumbService } from '../../core/navigation/route-trail';
import { UnsavedChangesService } from '../../core/navigation/unsaved-changes';
import { SessionStore } from '../../core/session/session.store';
import { AlcoFormField } from '../../shared/forms/form-field';
import { AlcoInput } from '../../shared/forms/input';
import { normalizeDecimalInput, trimDecimalZeros } from '../../shared/utils/decimal';
import { AlcoButton } from '../../shared/ui/button/button';
import { AlcoErrorState } from '../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../shared/ui/page-header/page-header';
import { AlcoSmartButton } from '../../shared/ui/smart-button/smart-button';
import { AlcoToastService } from '../../shared/ui/toast/toast.service';
import { AccountingApi } from '../accounting/data-access/accounting-api';
import { ACCOUNTING } from '../invoicing/invoicing-presentation';
import { ASSET_ERRORS } from './assets-presentation';
import { AssetsApi } from './data-access/assets-api';
import { AssetCategory, CategoryWrite, EntryPeriod } from './data-access/assets-models';

type Basis = 'duration' | 'rate';

/** « Modèle d'amortissement » as Odoo 20 (note backend 0078): the accounts are on the account. */
@Component({
  selector: 'alco-asset-category-form',
  imports: [
    ReactiveFormsModule,
    AlcoButton,
    AlcoErrorState,
    AlcoFormField,
    AlcoInput,
    AlcoLoading,
    AlcoPageHeader,
    AlcoSmartButton,
  ],
  templateUrl: './category-form.html',
  styleUrls: ['../accounting/accounting-sheet.scss', './category-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetCategoryFormPage {
  private readonly api = inject(AssetsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(AlcoToastService);
  private readonly session = inject(SessionStore);
  private readonly breadcrumbs = inject(BreadcrumbService);
  private readonly categoryId = this.route.snapshot.paramMap.get('id');

  protected readonly accounting = ACCOUNTING;
  protected readonly isNew = this.categoryId === null;
  protected readonly canSave = computed(() => this.session.can('assets.manage_categories'));
  protected readonly category = signal<AssetCategory | null>(null);
  protected readonly loadError = signal<UserError | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<UserError | null>(null);
  protected readonly ready = computed(() => this.isNew || this.category() !== null);
  protected readonly title = computed(
    () => this.category()?.name ?? 'Nouveau modèle d’amortissement',
  );
  /** « Immobilisation(s) »: the assets of this model. */
  protected readonly assetCount = requestState(() =>
    this.categoryId
      ? this.api.assets({ category: this.categoryId }).pipe(map((page) => page.count))
      : of(null),
  );
  /** The journals of miscellaneous operations, where the depreciation goes. */
  protected readonly journals = toSignal(
    inject(AccountingApi)
      .journals({ status: 'active', journalType: 'general' })
      .pipe(
        map((page) => page.results),
        catchError(() => of([])),
      ),
    { initialValue: [] },
  );

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    basis: new FormControl<Basis>('duration', { nonNullable: true }),
    duration: new FormControl<number | null>(5, {
      validators: [Validators.required, Validators.min(1), Validators.max(1200)],
    }),
    period: new FormControl<EntryPeriod>('year', { nonNullable: true }),
    rate: new FormControl('20', { nonNullable: true }),
    non_depreciable_rate: new FormControl('0', { nonNullable: true }),
    journal: new FormControl('', { nonNullable: true }),
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  protected readonly byRate = computed(() => this.value().basis === 'rate');

  constructor() {
    inject(UnsavedChangesService).track(() => this.form.dirty && !this.saving());
    if (this.categoryId) {
      this.api.category(this.categoryId).subscribe({
        next: (category) => this.fill(category),
        error: (failure: unknown) => this.loadError.set(toUserError(failure, ASSET_ERRORS)),
      });
    }
    effect(() => {
      const category = this.category();
      if (category) {
        untracked(() => this.breadcrumbs.nameCurrent(category.name));
      }
    });
    effect(() => {
      if (this.canSave()) {
        this.form.enable();
      } else {
        this.form.disable();
      }
    });
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.canSave()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    const months = this.months();
    if (months === null) {
      this.form.controls.rate.setErrors({ server: 'Saisissez un taux entre 1 et 100 (ex. 20).' });
    }
    const share = normalizeDecimalInput(this.form.controls.non_depreciable_rate.value || '0');
    if (share === null || Number(share) < 0 || Number(share) >= 100) {
      this.form.controls.non_depreciable_rate.setErrors({
        server: 'Saisissez un pourcentage entre 0 et 99,99.',
      });
    }
    if (this.form.invalid || months === null || share === null) {
      return;
    }
    this.saving.set(true);
    try {
      const payload = this.payload(months, share);
      const saved = this.categoryId
        ? await firstValueFrom(this.api.updateCategory(this.categoryId, payload))
        : await firstValueFrom(this.api.createCategory(payload));
      this.form.markAsPristine();
      this.toast.success('Modèle enregistré.');
      if (this.isNew) {
        await this.router.navigate(['..', saved.public_id], { relativeTo: this.route });
      } else {
        this.fill(saved);
      }
    } catch (failure) {
      this.error.set(toUserError(failure, ASSET_ERRORS));
    } finally {
      this.saving.set(false);
    }
  }

  /** The duration in months: n years or months, or 100 / rate years (« Basé sur Taux »). */
  private months(): number | null {
    const value = this.form.getRawValue();
    if (value.basis === 'duration') {
      const count = Number(value.duration);
      return value.period === 'year' ? count * 12 : count;
    }
    const rate = Number(normalizeDecimalInput(value.rate) ?? NaN);
    return rate > 0 && rate <= 100 ? Math.max(1, Math.round(1200 / rate)) : null;
  }

  private payload(months: number, share: string): CategoryWrite {
    const value = this.form.getRawValue();
    return {
      name: value.name.trim(),
      journal: value.journal || null,
      default_duration_months: months,
      entry_period: value.basis === 'rate' ? 'year' : value.period,
      non_depreciable_rate: share,
    };
  }

  private fill(category: AssetCategory): void {
    this.category.set(category);
    const months = category.default_duration_months;
    const inYears = category.entry_period === 'year' && months % 12 === 0;
    this.form.reset({
      name: category.name,
      basis: 'duration',
      duration: inYears ? months / 12 : months,
      period: inYears ? 'year' : 'month',
      rate: String(Math.round((1200 / months) * 100) / 100),
      non_depreciable_rate: trimDecimalZeros(category.non_depreciable_rate, 0),
      journal: category.journal?.public_id ?? '',
    });
  }
}
