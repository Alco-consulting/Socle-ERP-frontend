import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, of, tap } from 'rxjs';

import { ApiClient } from '../http/api-client';

/** The product's name and its client's charter (`application/`, backend note 0080). */
export interface BrandDto {
  readonly name: string;
  /** `#rrggbb`, or `null` when the company has none. */
  readonly primary_color: string | null;
  readonly secondary_color: string | null;
  /** The address of the company's logo, or `null` when it has none. */
  readonly logo: string | null;
}

/** Alco's own: until the server answers, and when it cannot. */
export const ALCO_BRAND: BrandDto = {
  name: 'Alco',
  primary_color: null,
  secondary_color: null,
  logo: null,
};

/** How long the first screen waits for the brand; past it, Alco's own. */
export const BRAND_WAIT_MS = 3_000;

const COLOR = /^#[0-9a-f]{6}$/i;

/** The text colour that reads best on `color` (WCAG contrast): white or near black. */
export function readableOn(color: string): string {
  const channel = (start: number) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const onWhite = 1.05 / (luminance + 0.05);
  const onDark = (luminance + 0.05) / 0.0603;
  return onWhite >= onDark ? '#ffffff' : '#1a1a1a';
}

/** The application's name, and its client's logo and colours, told by its own server. */
@Injectable({ providedIn: 'root' })
export class Brand {
  private readonly document = inject(DOCUMENT);
  private readonly api = inject(ApiClient);
  private readonly state = signal<BrandDto>(ALCO_BRAND);
  private defaultIcon: string | null = null;

  readonly current = this.state.asReadonly();
  readonly name = computed(() => this.state().name);
  readonly logo = computed(() => this.state().logo);
  /** Alco's own mark and wordmark (« Alco Consulting »): Alco's name, no logo given. */
  readonly isAlco = computed(
    () => this.state().logo === null && this.state().name === ALCO_BRAND.name,
  );
  /** The full name read by screen readers. */
  readonly fullName = computed(() => (this.isAlco() ? 'Alco Consulting' : this.state().name));

  /** The brand told by the server: its logo in the tab, its colours in the page's styles. */
  set(brand: BrandDto): void {
    this.state.set(brand);
    this.showIcon(brand.logo);
    this.paint(brand);
  }

  /** Asks the server; on failure, the brand stays as it is. */
  load(): Observable<unknown> {
    return this.api
      .get<BrandDto>('application/', {
        skipCompany: true,
        skipLoading: true,
        skipSessionExpiry: true,
        timeoutMs: BRAND_WAIT_MS,
      })
      .pipe(
        tap((found) => this.set(found)),
        catchError(() => of(null)),
      );
  }

  private showIcon(logo: string | null): void {
    const icon = this.document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!icon) {
      return;
    }
    this.defaultIcon ??= icon.getAttribute('href');
    if (logo) {
      icon.removeAttribute('type');
      icon.href = logo;
    } else if (this.defaultIcon !== null) {
      icon.setAttribute('href', this.defaultIcon);
    }
  }

  /** Custom properties read by the sign-in page and the top bar; none without a colour. */
  private paint(brand: BrandDto): void {
    const primary = valid(brand.primary_color);
    const on = primary && readableOn(primary);
    const properties: Record<string, string | null> = {
      '--brand-primary': primary,
      '--brand-on-primary': on,
      '--brand-on-primary-muted': on && `color-mix(in srgb, ${on} 78%, transparent)`,
      '--brand-plate':
        primary &&
        `linear-gradient(120deg, ${primary} 0%, color-mix(in srgb, ${primary} 72%, #000) 100%)`,
      '--brand-secondary': valid(brand.secondary_color),
    };
    const style = this.document.documentElement.style;
    for (const [name, value] of Object.entries(properties)) {
      if (value) {
        style.setProperty(name, value);
      } else {
        style.removeProperty(name);
      }
    }
  }
}

function valid(color: string | null): string | null {
  return color && COLOR.test(color) ? color : null;
}

/** App initializer: the brand asked before the first screen; on failure, Alco's own. */
export function loadBrand(): Observable<unknown> {
  return inject(Brand).load();
}
