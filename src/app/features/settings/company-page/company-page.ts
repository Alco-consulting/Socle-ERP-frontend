import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { Brand } from '../../../core/brand/brand';
import { serverFieldErrors } from '../../../core/errors/field-errors';
import { UserError, toUserError } from '../../../core/errors/user-error';
import { ApiError, toApiError } from '../../../core/http/api-error';
import { UnsavedChangesService } from '../../../core/navigation/unsaved-changes';
import { SessionStore } from '../../../core/session/session.store';
import { AlcoFormField } from '../../../shared/forms/form-field';
import { AlcoInput } from '../../../shared/forms/input';
import { inputFormat } from '../../../shared/forms/validators';
import { AlcoButton } from '../../../shared/ui/button/button';
import { AlcoErrorState } from '../../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../../shared/ui/page-header/page-header';
import { AlcoToastService } from '../../../shared/ui/toast/toast.service';
import {
  Company,
  CompanyChanges,
  DateFormat,
  NumberFormat,
  SettingsApi,
} from '../data-access/settings-api';
import { DATE_FORMATS, NUMBER_FORMATS, SETTINGS_ERRORS } from '../settings-presentation';

const REGIONS = new Intl.DisplayNames(['fr'], { type: 'region' });

/** The charter's rules, as the server checks them (backend note 0080). */
const COLOR = /^#[0-9a-fA-F]{6}$/;
const colorFormat = inputFormat(COLOR, 'Saisissez une couleur au format #1d2086.');
const LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_REFUSED = 'Choisissez une image PNG, JPEG ou WebP, 1 Mo au plus.';
type ColorField = 'primary_color' | 'secondary_color';

/** Paramètres › Société, as Odoo's company form, with its charter (backend note 0080). */
@Component({
  selector: 'alco-company-page',
  imports: [
    ReactiveFormsModule,
    AlcoButton,
    AlcoErrorState,
    AlcoFormField,
    AlcoInput,
    AlcoLoading,
    AlcoPageHeader,
  ],
  templateUrl: './company-page.html',
  styleUrls: ['../../accounting/accounting-sheet.scss', './company-page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompanyPage {
  private readonly api = inject(SettingsApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(AlcoToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly brand = inject(Brand);

  protected readonly canSave = computed(() => this.session.can('companies.update'));
  protected readonly dateFormats = DATE_FORMATS;
  protected readonly numberFormats = NUMBER_FORMATS;

  protected readonly form = new FormGroup({
    legal_name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(255)],
    }),
    trade_name: new FormControl('', { nonNullable: true, validators: Validators.maxLength(255) }),
    registration_number: new FormControl('', {
      nonNullable: true,
      validators: Validators.maxLength(64),
    }),
    tax_identifier: new FormControl('', {
      nonNullable: true,
      validators: Validators.maxLength(64),
    }),
    address: new FormControl('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true, validators: Validators.maxLength(128) }),
    phone: new FormControl('', { nonNullable: true, validators: Validators.maxLength(32) }),
    email: new FormControl('', { nonNullable: true, validators: Validators.email }),
    number_format: new FormControl<NumberFormat>('space_comma', { nonNullable: true }),
    date_format: new FormControl<DateFormat>('DD/MM/YYYY', { nonNullable: true }),
    primary_color: new FormControl('', { nonNullable: true, validators: colorFormat }),
    secondary_color: new FormControl('', { nonNullable: true, validators: colorFormat }),
  });

  /** The logo chosen on screen, kept until saved: an image, or its removal. */
  protected readonly logoChoice = signal<File | 'remove' | null>(null);
  protected readonly logoError = signal<string | null>(null);
  private readonly chosenPreview = signal<string | null>(null);
  protected readonly logoPreview = computed(() =>
    this.logoChoice() === 'remove' ? null : (this.chosenPreview() ?? this.company()?.logo ?? null),
  );

  protected readonly company = signal<Company | null>(null);
  protected readonly loadError = signal<UserError | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<UserError | null>(null);
  protected readonly invalidSubmit = signal(false);
  protected readonly title = computed(() => {
    const company = this.company();
    return company ? company.trade_name || company.legal_name : 'Société';
  });
  protected readonly country = computed(() => {
    const code = this.company()?.country ?? '';
    return code ? `${REGIONS.of(code) ?? code} (${code})` : '';
  });

  constructor() {
    inject(UnsavedChangesService).track(() => this.dirty());
    inject(DestroyRef).onDestroy(() => this.showChosen(null));
    effect(() => {
      const id = this.session.activeCompany()?.id;
      if (id) {
        untracked(() => this.load(id));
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

  /** Unsaved changes: in the fields, or a logo chosen or removed. */
  protected dirty(): boolean {
    return this.form.dirty || this.logoChoice() !== null;
  }

  /** What the colour picker shows: a complete colour only, white without one. */
  protected swatch(field: ColorField): string {
    const color = this.form.controls[field].value;
    return COLOR.test(color) ? color.toLowerCase() : '#ffffff';
  }

  protected pickColor(field: ColorField, event: Event): void {
    const control = this.form.controls[field];
    control.setValue((event.target as HTMLInputElement).value);
    control.markAsDirty();
  }

  protected chooseLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const image = input.files?.[0];
    input.value = '';
    if (!image) {
      return;
    }
    if (!LOGO_TYPES.includes(image.type) || image.size > LOGO_MAX_BYTES) {
      this.logoError.set(LOGO_REFUSED);
      return;
    }
    this.logoError.set(null);
    this.showChosen(image);
    this.logoChoice.set(image);
  }

  protected removeLogo(): void {
    this.logoError.set(null);
    this.showChosen(null);
    this.logoChoice.set(this.company()?.logo ? 'remove' : null);
  }

  protected async save(): Promise<void> {
    const company = this.company();
    if (!company || this.saving() || !this.canSave()) {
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
    const changes = this.changes(company);
    const logo = this.logoChoice();
    if (Object.keys(changes).length === 0 && logo === null) {
      this.form.markAsPristine();
      this.toast.info('Aucune modification à enregistrer.');
      return;
    }
    this.saving.set(true);
    let charterSaved = false;
    try {
      if (Object.keys(changes).length > 0) {
        this.fill(await firstValueFrom(this.api.updateCompany(company.public_id, changes)));
        charterSaved = 'primary_color' in changes || 'secondary_color' in changes;
      }
      if (logo instanceof File) {
        this.fill(await firstValueFrom(this.api.setCompanyLogo(company.public_id, logo)));
        charterSaved = true;
      } else if (logo === 'remove') {
        await firstValueFrom(this.api.removeCompanyLogo(company.public_id));
        this.fill({ ...(this.company() ?? company), logo: null });
        charterSaved = true;
      }
      this.clearLogoChoice();
      this.toast.success('Fiche de la société enregistrée.');
    } catch (failure) {
      this.showFailure(toApiError(failure));
    } finally {
      this.saving.set(false);
      if (charterSaved) {
        this.brand.load().subscribe();
      }
    }
  }

  protected discard(): void {
    const company = this.company();
    if (company) {
      this.fill(company);
    }
    this.clearLogoChoice();
    this.error.set(null);
    this.invalidSubmit.set(false);
  }

  private load(id: string): void {
    this.company.set(null);
    this.loadError.set(null);
    this.clearLogoChoice();
    this.api.company(id).subscribe({
      next: (company) => this.fill(company),
      error: (failure: unknown) => this.loadError.set(toUserError(failure, SETTINGS_ERRORS)),
    });
  }

  private fill(company: Company): void {
    this.company.set(company);
    this.form.reset({
      legal_name: company.legal_name,
      trade_name: company.trade_name,
      registration_number: company.registration_number,
      tax_identifier: company.tax_identifier,
      address: company.address,
      city: company.city,
      phone: company.phone,
      email: company.email,
      number_format: company.number_format,
      date_format: company.date_format,
      primary_color: company.primary_color,
      secondary_color: company.secondary_color,
    });
  }

  private clearLogoChoice(): void {
    this.showChosen(null);
    this.logoChoice.set(null);
    this.logoError.set(null);
  }

  /** The chosen image shown before it is saved; its object URL released when replaced. */
  private showChosen(image: File | null): void {
    const previous = this.chosenPreview();
    if (previous) {
      URL.revokeObjectURL(previous);
    }
    this.chosenPreview.set(image ? URL.createObjectURL(image) : null);
  }

  /** Only the fields changed, trimmed: a partial update. */
  private changes(company: Company): CompanyChanges {
    const value = this.form.getRawValue();
    const changes: Record<string, string> = {};
    for (const [name, raw] of Object.entries(value)) {
      const text = name.endsWith('_color') ? raw.trim().toLowerCase() : raw.trim();
      if (text !== company[name as keyof CompanyChanges]) {
        changes[name] = text;
      }
    }
    return changes as CompanyChanges;
  }

  private showFailure(error: ApiError): void {
    if (error.kind === 'unauthenticated') {
      return;
    }
    const fields = serverFieldErrors(error);
    const names = Object.keys(fields).filter((name) => this.form.get(name));
    for (const name of names) {
      this.form.get(name)?.setErrors({ server: fields[name] });
    }
    if (names.length > 0) {
      this.invalidSubmit.set(true);
      this.focus(names[0]);
      return;
    }
    this.error.set(toUserError(error, SETTINGS_ERRORS));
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
