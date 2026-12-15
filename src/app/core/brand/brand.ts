import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';

import { ApiClient } from '../http/api-client';

/** `ApplicationSerializer` of the backend (`application/`): what this deployment shows. */
export interface BrandDto {
  readonly name: string;
  readonly primary_color: string | null;
  readonly accent_color: string | null;
  /** A `data:` URL (PNG, JPEG or WebP); `null` when the application has no logo of its own. */
  readonly logo: string | null;
}

/** Alco's own: until the server answers, and when it cannot. */
export const ALCO_BRAND: BrandDto = {
  name: 'Alco',
  primary_color: null,
  accent_color: null,
  logo: null,
};

/** How long the first screen waits for the brand; past it, Alco's own. */
export const BRAND_WAIT_MS = 3_000;

/** The application's name and logo, told by its own server (backend note 0080). */
@Injectable({ providedIn: 'root' })
export class Brand {
  private readonly document = inject(DOCUMENT);
  private readonly state = signal<BrandDto>(ALCO_BRAND);

  readonly current = this.state.asReadonly();
  readonly name = computed(() => this.state().name);
  readonly logo = computed(() => this.state().logo);
  /** Alco's own mark and wordmark (« Alco Consulting »): Alco's name, no logo given. */
  readonly isAlco = computed(
    () => this.state().logo === null && this.state().name === ALCO_BRAND.name,
  );
  /** The full name read by screen readers. */
  readonly fullName = computed(() => (this.isAlco() ? 'Alco Consulting' : this.state().name));

  /** The brand told by the server; its logo becomes the tab's icon. */
  set(brand: BrandDto): void {
    this.state.set(brand);
    const icon = this.document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (brand.logo && icon) {
      icon.removeAttribute('type');
      icon.href = brand.logo;
    }
  }
}

/** App initializer: the brand asked before the first screen; on failure, Alco's own. */
export function loadBrand(): Observable<unknown> {
  const brand = inject(Brand);
  return inject(ApiClient)
    .get<BrandDto>('application/', {
      skipCompany: true,
      skipLoading: true,
      skipSessionExpiry: true,
      timeoutMs: BRAND_WAIT_MS,
    })
    .pipe(
      tap((found) => brand.set(found)),
      catchError(() => of(null)),
    );
}
