import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

import { Brand } from '../../brand/brand';

/**
 * Alco's mark and its name. Both versions of the mark are in the page: the light one
 * (public/svg/logo-alco.svg, as provided) and the dark one (logo-alco-dark.svg); the global
 * styles show the one of the theme shown (styles/_base.scss, `.logo-light` / `.logo-dark`).
 * Another application shows its own logo and name (`Brand`).
 */
@Component({
  selector: 'alco-logo',
  template: `
    @if (brand.isAlco()) {
      <img class="mark logo-light" src="svg/logo-alco.svg" width="28" height="28" alt="" />
      <img class="mark logo-dark" src="svg/logo-alco-dark.svg" width="28" height="28" alt="" />
      <span class="wordmark">
        <span class="name">Alco</span>
        <span class="suffix">Consulting</span>
      </span>
    } @else {
      @if (brand.logo(); as logo) {
        <img class="mark" [src]="logo" width="28" height="28" alt="" />
      }
      <span class="wordmark">
        <span class="name">{{ brand.name() }}</span>
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      color: inherit;
    }
    .mark {
      flex: none;
      width: 28px;
      height: 28px;
      object-fit: contain;
    }
    .wordmark {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-1);
      line-height: 1;
    }
    .name {
      font-size: var(--font-size-lead);
      font-weight: var(--font-weight-semibold);
      letter-spacing: -0.01em;
    }
    .suffix {
      color: var(--color-text-muted);
      font-size: var(--font-size-caption);
      font-weight: var(--font-weight-medium);
    }
    :host(.compact) .suffix {
      display: none;
    }
    @media (max-width: 767.98px) {
      .suffix {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.compact]': 'compact()' },
})
export class AlcoLogo {
  protected readonly brand = inject(Brand);

  /** Hides « Consulting » (narrow screens). */
  readonly compact = input(false);
}
