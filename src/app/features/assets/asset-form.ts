import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, catchError, firstValueFrom, map, of, switchMap, tap } from 'rxjs';

import { UserError, toUserError } from '../../core/errors/user-error';
import { UnsavedChangesService } from '../../core/navigation/unsaved-changes';
import { SessionStore } from '../../core/session/session.store';
import {
  AlcoAutocomplete,
  AutocompleteOption,
  AutocompleteSearch,
} from '../../shared/forms/autocomplete';
import { AlcoFormField } from '../../shared/forms/form-field';
import { AlcoInput } from '../../shared/forms/input';
import { AlcoButton } from '../../shared/ui/button/button';
import { AlcoErrorState } from '../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../shared/ui/page-header/page-header';
import { AlcoToastService } from '../../shared/ui/toast/toast.service';
import { localToday } from '../../shared/utils/dates';
import { isZeroDecimal, normalizeDecimalInput, trimDecimalZeros } from '../../shared/utils/decimal';
import { EntriesApi } from '../accounting/data-access/entries-api';
import { ASSET_ERRORS, linearRate } from './assets-presentation';
import { AssetsApi } from './data-access/assets-api';
import { Asset, AssetAccountSection, AssetWrite } from './data-access/assets-models';

/** A new asset, or a draft one: its account proposes the model, the model its duration (Odoo). */
@Component({
  selector: 'alco-asset-form',
  imports: [
    ReactiveFormsModule,
    AlcoAutocomplete,
    AlcoButton,
    AlcoErrorState,
    AlcoFormField,
    AlcoInput,
    AlcoLoading,
    AlcoPageHeader,
  ],
  templateUrl: './asset-form.html',
  styleUrls: ['../accounting/accounting-sheet.scss', './category-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetFormPage {
  private readonly api = inject(AssetsApi);
  private readonly entries = inject(EntriesApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(AlcoToastService);
  private readonly session = inject(SessionStore);
  private readonly assetId = this.route.snapshot.paramMap.get('id');

  protected readonly isNew = this.assetId === null;
  protected readonly asset = signal<Asset | null>(null);
  protected readonly loadError = signal<UserError | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<UserError | null>(null);
  protected readonly ready = computed(() => this.isNew || this.asset() !== null);
  protected readonly title = computed(() => this.asset()?.name ?? 'Nouvelle immobilisation');
  protected readonly categories = toSignal(
    this.api.categories('active').pipe(
      map((page) => page.results),
      catchError(() => of([])),
    ),
    { initialValue: [] },
  );

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    asset_account: new FormControl<AutocompleteOption | null>(null, {
      validators: Validators.required,
    }),
    category: new FormControl('', { nonNullable: true, validators: Validators.required }),
    acquisition_date: new FormControl(localToday(), {
      nonNullable: true,
      validators: Validators.required,
    }),
    gross_value: new FormControl('', { nonNullable: true, validators: Validators.required }),
    /** Asked in years (n); kept in months by the server. */
    duration_years: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(1), Validators.max(100)],
    }),
    commissioning_date: new FormControl('', { nonNullable: true }),
    residual_value: new FormControl('', { nonNullable: true }),
    reference: new FormControl('', { nonNullable: true, validators: Validators.maxLength(64) }),
    partner: new FormControl<AutocompleteOption | null>(null),
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  /** Taux linéaire = 1 / n. */
  protected readonly rate = computed(() => {
    const years = Number(this.value().duration_years);
    return years >= 1 ? linearRate(years * 12) : '';
  });
  /** The account's « Amortissement » section (note backend 0078). */
  protected readonly section = signal<AssetAccountSection | null>(null);
  /** The depreciation and expense accounts the posting uses: the section's, else the model's. */
  protected readonly accounts = computed(() => {
    const section = this.section();
    const chosen = this.categories().find((item) => item.public_id === this.value().category);
    if (!section && !chosen) {
      return null;
    }
    return {
      depreciation:
        (section?.accumulated_depreciation_account ?? chosen?.accumulated_depreciation_account)
          ?.code ?? '—',
      expense:
        (section?.depreciation_expense_account ?? chosen?.depreciation_expense_account)?.code ??
        '—',
    };
  });

  /** Every account of the chart that takes entries, searched by code or name. */
  protected readonly searchAccounts: AutocompleteSearch = (term) =>
    this.entries.postableAccounts(term).pipe(
      map((found) =>
        found.map((account) => ({
          id: account.public_id,
          label: account.code,
          detail: account.name,
        })),
      ),
    );

  /** The company's partners, searched by code or name: the supplier of the asset. */
  protected readonly searchPartners: AutocompleteSearch = (term) =>
    this.entries.partners(term).pipe(
      map((found) =>
        found.map((partner) => ({
          id: partner.public_id,
          label: partner.name,
          detail: partner.code,
        })),
      ),
    );

  constructor() {
    inject(UnsavedChangesService).track(() => this.form.dirty && !this.saving());
    if (this.assetId) {
      this.api.asset(this.assetId).subscribe({
        next: (asset) => this.fill(asset),
        error: (failure: unknown) => this.loadError.set(toUserError(failure, ASSET_ERRORS)),
      });
    }
    // An account chosen proposes its model, as Odoo (the asset may take another one).
    this.form.controls.asset_account.valueChanges
      .pipe(
        tap(() => this.section.set(null)),
        switchMap((chosen) => (chosen ? this.sectionOf(chosen.id) : of(null))),
        takeUntilDestroyed(),
      )
      .subscribe((section) => {
        this.section.set(section);
        if (section?.model) {
          this.form.controls.category.setValue(section.model.public_id);
        }
      });
    // A model chosen proposes its duration (the asset may keep another one).
    this.form.controls.category.valueChanges.pipe(takeUntilDestroyed()).subscribe((id) => {
      const chosen = this.categories().find((category) => category.public_id === id);
      if (chosen) {
        this.form.controls.duration_years.setValue(
          Math.max(1, Math.round(chosen.default_duration_months / 12)),
        );
      }
    });
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    const amount = normalizeDecimalInput(this.form.controls.gross_value.value);
    if (amount === null) {
      this.form.controls.gross_value.setErrors({ server: 'Saisissez un montant (ex. 150000).' });
    }
    const residualText = this.form.controls.residual_value.value.trim();
    // Empty: the model's share for a new asset, 0 for a draft (what the form shows).
    const residual = residualText ? normalizeDecimalInput(residualText) : this.isNew ? '' : '0';
    if (residual === null) {
      this.form.controls.residual_value.setErrors({ server: 'Saisissez un montant (ex. 0).' });
    }
    if (this.form.invalid || amount === null || residual === null) {
      return;
    }
    this.saving.set(true);
    try {
      const saved = this.assetId
        ? await firstValueFrom(this.api.updateAsset(this.assetId, this.payload(amount, residual)))
        : await firstValueFrom(this.api.createAsset(this.payload(amount, residual)));
      this.form.markAsPristine();
      this.toast.success('Immobilisation enregistrée.');
      await this.router.navigate(this.isNew ? ['..', saved.public_id] : ['..'], {
        relativeTo: this.route,
      });
    } catch (failure) {
      this.error.set(toUserError(failure, ASSET_ERRORS));
    } finally {
      this.saving.set(false);
    }
  }

  private payload(amount: string, residual: string): AssetWrite {
    const value = this.form.getRawValue();
    return {
      category: value.category,
      name: value.name.trim(),
      reference: value.reference.trim(),
      acquisition_date: value.acquisition_date,
      currency: this.session.activeCompany()?.currency ?? '',
      gross_value: amount,
      // Left empty: the model's « Non amortissable » share (note backend 0078).
      ...(residual ? { residual_value: residual } : {}),
      asset_account: value.asset_account?.id ?? null,
      commissioning_date: value.commissioning_date || null,
      duration_months: Number(value.duration_years) * 12,
      partner: value.partner?.id ?? null,
    };
  }

  private sectionOf(accountId: string): Observable<AssetAccountSection | null> {
    return this.api.accountSection(accountId).pipe(catchError(() => of(null)));
  }

  private fill(asset: Asset): void {
    this.asset.set(asset);
    if (asset.asset_account) {
      this.sectionOf(asset.asset_account.public_id).subscribe((section) =>
        this.section.set(section),
      );
    }
    this.form.reset(
      {
        name: asset.name,
        asset_account: asset.asset_account
          ? { id: asset.asset_account.public_id, label: asset.asset_account.code }
          : null,
        category: asset.category.public_id,
        acquisition_date: asset.acquisition_date,
        gross_value: trimDecimalZeros(asset.gross_value, 0),
        duration_years: Math.max(1, Math.round(asset.duration_months / 12)),
        commissioning_date: asset.commissioning_date ?? '',
        residual_value: isZeroDecimal(asset.residual_value)
          ? ''
          : trimDecimalZeros(asset.residual_value, 0),
        reference: asset.reference,
        partner: asset.partner ? { id: asset.partner.public_id, label: asset.partner.code } : null,
      },
      { emitEvent: false },
    );
  }
}
