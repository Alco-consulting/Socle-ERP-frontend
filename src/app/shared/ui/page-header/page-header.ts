import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
} from '@angular/core';

import { HOST_DRESS } from '../../host/host-dress';
import { HostTitle, ScreenTitle } from '../../host/host-title';

/**
 * Page heading as the plate: the title (the page's only h1), status, subtitle and actions on
 * the logo's gradient, a rounded card. Slots: `[alcoPageStatus]`, `[alcoPageActions]`. A form's
 * heading stays in view (`sticky`) and says its changes not saved yet (`dirty`). In another
 * application, the title goes to its own bar (`HostTitle`): only the status and the actions stay.
 */
@Component({
  selector: 'alco-page-header',
  host: { '[class.alco-plate]': '!hosted', '[class.sticky]': 'sticky() && !hosted' },
  template: `
    <div class="heading">
      @if (!hosted) {
        <h1 class="alco-page-title">{{ title() }}</h1>
      }
      <ng-content select="[alcoPageStatus]" />
      @if (dirty()) {
        <span class="dirty" role="status">
          <span class="dirty-dot" aria-hidden="true"></span>
          Modifications non enregistrées
        </span>
      }
      @if (subtitle() && !hosted) {
        <p class="subtitle">{{ subtitle() }}</p>
      }
    </div>
    <div class="actions"><ng-content select="[alcoPageActions]" /></div>
  `,
  styles: `
    @use 'mode';

    @if mode.$hosted {
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
      }
      .heading:not(:has(*)),
      .actions:empty {
        display: none;
      }
      .heading,
      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }
      .actions {
        margin-left: auto;
      }
      .dirty {
        color: var(--color-warning-text);
        font-size: var(--font-size-caption);
        font-weight: var(--font-weight-semibold);
      }
    } @else {
      /* On the plate (global .alco-plate). */
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3) var(--space-4);
      }
      /* Kept under the menu while the form scrolls. */
      :host(.sticky) {
        position: sticky;
        top: calc(var(--topbar-height) + var(--module-nav-height) + var(--space-2));
        z-index: var(--z-sticky);
        padding-block: var(--space-4);
        /* L'interstice au-dessus de l'en-tête collé prend la couleur de la page : le formulaire
           qui défile dessous n'y apparaît pas. */
        box-shadow:
          0 calc(-1 * var(--space-2)) 0 var(--space-2) var(--color-bg),
          var(--shadow-brand);
      }
      h1 {
        font-size: var(--font-size-plate-title);
        font-weight: var(--font-weight-heavy);
      }
      .dirty {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--color-warning-soft);
        color: var(--color-warning-text);
        font-size: var(--font-size-caption);
        font-weight: var(--font-weight-semibold);
      }
      .dirty-dot {
        width: 0.5rem;
        height: 0.5rem;
        border-radius: var(--radius-pill);
        background: currentColor;
      }
      .heading {
        display: flex;
        flex: 1 1 16rem;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) var(--space-3);
        min-width: 0;
      }
      .subtitle {
        flex-basis: 100%;
        margin: 0;
        color: var(--color-text-muted);
      }
      .actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }
      .actions:empty {
        display: none;
      }
      /* Sur un téléphone, l'en-tête ne colle pas : il resterait sur la moitié de l'écran. Relatif,
         pour garder l'anneau du logo dans la carte, et sans le décalage « top » du mode collant. */
      @media (max-width: 767.98px) {
        :host(.sticky) {
          position: relative;
          top: auto;
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlcoPageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  /** A form: the heading, with its Save button, stays in view while the page scrolls. */
  readonly sticky = input(false);
  /** The form holds changes not saved yet: said next to the title. */
  readonly dirty = input(false);

  protected readonly hosted = inject(HOST_DRESS) !== null;

  constructor() {
    if (this.hosted) {
      const bar = inject(HostTitle);
      let shown: ScreenTitle | null = null;
      effect(() => bar.set((shown = { title: this.title(), subtitle: this.subtitle() })));
      inject(DestroyRef).onDestroy(() => bar.clear(shown));
    }
  }
}
