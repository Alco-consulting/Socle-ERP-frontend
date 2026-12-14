import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, firstValueFrom, map, of } from 'rxjs';

import { serverFieldErrors } from '../../../core/errors/field-errors';
import { UserError, toUserError } from '../../../core/errors/user-error';
import { ApiError, toApiError } from '../../../core/http/api-error';
import { BreadcrumbService } from '../../../core/navigation/route-trail';
import { UnsavedChangesService } from '../../../core/navigation/unsaved-changes';
import { SessionStore } from '../../../core/session/session.store';
import {
  AlcoAutocomplete,
  AutocompleteOption,
  AutocompleteSearch,
} from '../../../shared/forms/autocomplete';
import { AlcoFormField } from '../../../shared/forms/form-field';
import { AlcoInput } from '../../../shared/forms/input';
import { AlcoTagSelect, TagOption } from '../../../shared/forms/tag-select';
import { AlcoButton } from '../../../shared/ui/button/button';
import { AlcoErrorState } from '../../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../../shared/ui/page-header/page-header';
import { AlcoToastService } from '../../../shared/ui/toast/toast.service';
import { AssetsApi } from '../../assets/data-access/assets-api';
import { AssetAccountSection, AssetCategory } from '../../assets/data-access/assets-models';
import { CurrencyOption } from '../../partners/data-access/partner-models';
import { PartnersApi } from '../../partners/data-access/partners-api';
import {
  ACCOUNTING_FIELD_MESSAGES,
  ACCOUNTING_REFERENTIAL_ERRORS,
  TYPE_SECTIONS,
} from '../accounting-presentation';
import { Account, AccountWrite, DetailedType, Journal } from '../data-access/accounting-models';
import { AccountingApi } from '../data-access/accounting-api';
import { EntriesApi } from '../data-access/entries-api';
import { TaxOption } from '../data-access/entry-models';
import { taxOptionLabel } from '../../taxes/taxes-presentation';

/** The types whose account gets an « Amortissement » section (note backend 0078). */
const DEPRECIABLE: readonly string[] = [
  'asset_fixed',
  'asset_non_current',
] satisfies DetailedType[];

const accountOption = (ref: AssetAccountSection['account'] | null): AutocompleteOption | null =>
  ref ? { id: ref.public_id, label: ref.code, detail: ref.name } : null;

/** Business refusals that belong to one field (by their stable code). */
const FIELD_OF_CODE: Readonly<Record<string, [string, string]>> = {
  accounting_account_code_exists: ['code', 'Ce code est déjà utilisé par un autre compte.'],
  accounting_account_currency_mismatch: [
    'currency',
    'Ce compte a déjà des écritures dans une autre devise.',
  ],
};

/**
 * Creation (`…/plan-comptable/nouveau`) and modification (`…/:id/modifier`) of an account:
 * code, name; « Comptabilité »: type (Odoo's list; created « selon le code », the server
 * gives the SYSCOHADA type of the code, its nature following), default taxes, currency,
 * lettering (left untouched at the creation, the server letters customers and suppliers),
 * obsolete (the account's state, through its commands) and group (shown only). The allowed
 * journals show only on an account that has some, to remove them. A modification sends
 * only the fields changed, never the code.
 */
@Component({
  selector: 'alco-account-form',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AlcoAutocomplete,
    AlcoButton,
    AlcoErrorState,
    AlcoFormField,
    AlcoInput,
    AlcoLoading,
    AlcoTagSelect,
    AlcoPageHeader,
  ],
  templateUrl: './account-form.html',
  styleUrls: ['../accounting-sheet.scss', './account-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountFormPage {
  private readonly api = inject(AccountingApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(AlcoToastService);
  private readonly breadcrumbs = inject(BreadcrumbService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly session = inject(SessionStore);

  protected readonly id = this.route.snapshot.paramMap.get('id');
  protected readonly isNew = this.id === null;
  protected readonly sections = TYPE_SECTIONS;
  protected readonly canSeeTaxes = this.session.can('taxes.read');

  protected readonly form = new FormGroup({
    code: new FormControl('', {
      nonNullable: true,
      validators: this.isNew ? [Validators.required, Validators.maxLength(32)] : [],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    /** Created blank: « selon le code », the server gives the type. */
    detailed_type: new FormControl<string>('', {
      nonNullable: true,
      validators: this.isNew ? [] : [Validators.required],
    }),
    default_taxes: new FormControl<readonly string[]>([], { nonNullable: true }),
    allowed_journals: new FormControl<readonly string[]>([], { nonNullable: true }),
    /** Empty: entries in any currency; set: only in this one (the server's rule). */
    currency: new FormControl<string>('', { nonNullable: true }),
    letterable: new FormControl(false, { nonNullable: true }),
    /** Odoo's « Obsolète »: the account inactive (its deactivate / reactivate commands). */
    obsolete: new FormControl(false, { nonNullable: true }),
  });

  /** Options of the API: active currencies, journals and taxes of the company. */
  protected readonly currencies = signal<readonly CurrencyOption[]>([]);
  protected readonly journals = signal<readonly Pick<Journal, 'public_id' | 'code' | 'name'>[]>([]);
  protected readonly taxes = signal<readonly TaxOption[]>([]);
  protected readonly taxOptions = computed<readonly TagOption[]>(() =>
    this.taxes().map((tax) => ({ id: tax.public_id, label: taxOptionLabel(tax) })),
  );
  protected readonly journalOptions = computed<readonly TagOption[]>(() =>
    this.journals().map((journal) => ({
      id: journal.public_id,
      label: `${journal.code} — ${journal.name}`,
    })),
  );

  protected readonly account = signal<Account | null>(null);
  protected readonly loadError = signal<UserError | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<UserError | null>(null);
  protected readonly invalidSubmit = signal(false);
  protected readonly ready = computed(() => this.isNew || this.account() !== null);

  private readonly assets = inject(AssetsApi);
  private readonly entries = inject(EntriesApi);
  /** « Amortissement » as Odoo 20: the model that creates the asset, its two accounts. */
  protected readonly showDepreciation = computed(() => {
    const account = this.account();
    return (
      account !== null &&
      DEPRECIABLE.includes(account.detailed_type) &&
      this.session.can('assets.read')
    );
  });
  protected readonly models = signal<readonly AssetCategory[]>([]);
  protected readonly depreciation = new FormGroup({
    model: new FormControl('', { nonNullable: true }),
    accumulated_depreciation_account: new FormControl<AutocompleteOption | null>(null),
    depreciation_expense_account: new FormControl<AutocompleteOption | null>(null),
  });
  /** Every account of the chart that takes entries, searched by code or name. */
  protected readonly searchAccounts: AutocompleteSearch = (term) =>
    this.entries
      .postableAccounts(term)
      .pipe(
        map((found) =>
          found.map((item) => ({ id: item.public_id, label: item.code, detail: item.name })),
        ),
      );

  constructor() {
    inject(UnsavedChangesService).track(() => this.form.dirty || this.depreciation.dirty);
    inject(PartnersApi)
      .currencies()
      .pipe(catchError(() => of(null)))
      .subscribe((page) =>
        this.currencies.set((page?.results ?? []).filter((item) => item.status === 'active')),
      );
    this.api
      .journals({ status: 'active' })
      .pipe(
        map((page) => page.results),
        catchError(() => of([] as Journal[])),
      )
      .subscribe((list) => this.journals.set(list));
    if (this.canSeeTaxes) {
      this.entries
        .taxes()
        .pipe(catchError(() => of([] as TaxOption[])))
        .subscribe((list) => this.taxes.set(list));
    }
    if (this.id) {
      this.api.account(this.id).subscribe({
        next: (account) => this.fill(account),
        error: (failure: unknown) =>
          this.loadError.set(toUserError(failure, ACCOUNTING_REFERENTIAL_ERRORS)),
      });
    } else {
      afterNextRender(() => this.focus('code'), { injector: this.injector });
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.invalidSubmit.set(true);
      this.focusFirstInvalid();
      return;
    }
    this.invalidSubmit.set(false);
    const account = this.account();
    if (account && !this.form.dirty && !this.depreciation.dirty) {
      this.toast.info('Aucune modification à enregistrer.');
      await this.router.navigate(['..'], { relativeTo: this.route });
      return;
    }
    this.saving.set(true);
    try {
      const changes = this.changes();
      let saved =
        account && Object.keys(changes).length === 0
          ? account
          : await firstValueFrom(
              account
                ? this.api.updateAccount(account.public_id, changes)
                : this.api.createAccount(this.creation()),
            );
      const obsolete = this.form.controls.obsolete.value;
      if (obsolete !== (saved.status === 'inactive')) {
        saved = await firstValueFrom(this.api.setAccountActive(saved.public_id, !obsolete));
      }
      if (account && this.depreciation.dirty) {
        const section = this.depreciation.getRawValue();
        await firstValueFrom(
          this.assets.saveAccountSection(account.public_id, {
            model: section.model || null,
            accumulated_depreciation_account: section.accumulated_depreciation_account?.id ?? null,
            depreciation_expense_account: section.depreciation_expense_account?.id ?? null,
          }),
        );
      }
      this.form.markAsPristine();
      this.depreciation.markAsPristine();
      if (account) {
        this.toast.success('Modifications enregistrées.');
        await this.router.navigate(['..'], { relativeTo: this.route });
      } else {
        this.toast.success(`Compte « ${saved.code} » créé.`);
        await this.router.navigate(['/app/comptabilite/plan-comptable', saved.public_id]);
      }
    } catch (failure) {
      this.showFailure(toApiError(failure));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    void this.router.navigate(this.isNew ? ['/app/comptabilite/plan-comptable'] : ['..'], {
      relativeTo: this.route,
    });
  }

  /** A type left « selon le code » and a lettering left untouched are the server's. */
  private creation(): AccountWrite {
    const value = this.form.getRawValue();
    return {
      code: value.code.trim(),
      name: value.name.trim(),
      ...(value.detailed_type ? { detailed_type: value.detailed_type as DetailedType } : {}),
      currency: value.currency || null,
      ...(this.form.controls.letterable.dirty ? { letterable: value.letterable } : {}),
      allowed_journals: value.allowed_journals,
      default_taxes: value.default_taxes,
    };
  }

  /** The fields changed (the state goes through its commands, never in the PATCH). */
  private changes(): Partial<Omit<AccountWrite, 'code'>> {
    const creation = this.creation() as unknown as Record<string, unknown>;
    const changes: Record<string, unknown> = {};
    for (const [name, control] of Object.entries(this.form.controls)) {
      if (name !== 'code' && name !== 'obsolete' && control.dirty) {
        changes[name] = creation[name];
      }
    }
    return changes;
  }

  private fill(account: Account): void {
    this.account.set(account);
    this.breadcrumbs.nameCurrent(`${account.code} — ${account.name}`, 1);
    this.form.setValue({
      code: account.code,
      name: account.name,
      detailed_type: account.detailed_type,
      default_taxes: account.default_taxes,
      allowed_journals: account.allowed_journals,
      currency: account.currency ?? '',
      letterable: account.letterable,
      obsolete: account.status === 'inactive',
    });
    this.form.markAsPristine();
    this.loadDepreciation(account);
    afterNextRender(() => this.focus('name'), { injector: this.injector });
  }

  /** The account's « Amortissement » section and the active models, for a fixed asset. */
  private loadDepreciation(account: Account): void {
    if (!DEPRECIABLE.includes(account.detailed_type) || !this.session.can('assets.read')) {
      return;
    }
    if (!this.session.can('assets.manage_categories')) {
      this.depreciation.disable();
    }
    this.assets
      .categories('active')
      .pipe(catchError(() => of(null)))
      .subscribe((page) => this.models.set(page?.results ?? []));
    this.assets
      .accountSection(account.public_id)
      .pipe(catchError(() => of(null)))
      .subscribe((section) =>
        this.depreciation.reset({
          model: section?.model?.public_id ?? '',
          accumulated_depreciation_account: accountOption(
            section?.accumulated_depreciation_account ?? null,
          ),
          depreciation_expense_account: accountOption(
            section?.depreciation_expense_account ?? null,
          ),
        }),
      );
  }

  private showFailure(error: ApiError): void {
    if (error.kind === 'unauthenticated') {
      return;
    }
    const fields: Record<string, string> = {
      ...serverFieldErrors(error, ACCOUNTING_FIELD_MESSAGES),
    };
    const business = error.code ? FIELD_OF_CODE[error.code] : undefined;
    if (business) {
      fields[business[0]] = business[1];
    }
    if (!this.showFields(fields)) {
      this.error.set(toUserError(error, ACCOUNTING_REFERENTIAL_ERRORS));
    }
  }

  private showFields(fields: Record<string, string>): boolean {
    const names = Object.keys(fields).filter((name) => this.form.get(name));
    for (const name of names) {
      this.form.get(name)?.setErrors({ server: fields[name] });
    }
    if (names.length > 0) {
      this.invalidSubmit.set(true);
      this.focus(names[0]);
    }
    return names.length > 0;
  }

  private focusFirstInvalid(): void {
    const first = Object.entries(this.form.controls).find(([, control]) => control.invalid);
    if (first) {
      this.focus(first[0]);
    }
  }

  private focus(name: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`[formControlName="${name}"]`)?.focus();
  }
}
