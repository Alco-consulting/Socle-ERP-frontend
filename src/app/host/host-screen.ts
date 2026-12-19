import { DOCUMENT, LocationStrategy } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { findApplication, findSection } from '../core/navigation/applications';
import { BackNavigation } from '../core/navigation/back-navigation';
import { BreadcrumbService } from '../core/navigation/route-trail';
import { HOST_DRESS } from '../shared/host/host-dress';
import { HostTitle } from '../shared/host/host-title';
import { AlcoButton } from '../shared/ui/button/button';
import { AlcoCard } from '../shared/ui/card/card';
import { AlcoEmptyState } from '../shared/ui/empty-state/empty-state';
import { AlcoToastOutlet } from '../shared/ui/toast/toast-outlet';
import { HostLocation, SCREENS_ROOT } from './host-frame';
import { ROOT_ID } from './host-page';

/** « Retour aux factures », « Retour au plan comptable », « Retour à la balance clients ». */
export function backLabel(list: string, url: string): string {
  if (/\/[0-9a-f-]{36}$/.test(url.split('?')[0])) {
    return '← Retour à la fiche';
  }
  const word = list.split(' ')[0];
  const article = /[sx]$/.test(word) ? 'aux' : /^(Balance|Clôture)$/.test(word) ? 'à la' : 'au';
  return `← Retour ${article} ${list.charAt(0).toLowerCase()}${list.slice(1)}`;
}

/** A screen inside the host's page: the way back above it, its title in the host's own bar. */
@Component({
  selector: 'alco-host-screen',
  imports: [RouterLink, RouterOutlet, AlcoButton],
  template: `
    @if (back(); as list) {
      <a
        alcoButton
        class="alco-back"
        variant="ghost"
        size="sm"
        [routerLink]="list.path"
        [queryParams]="list.query"
        >{{ list.label }}</a
      >
    }
    <router-outlet />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostScreen {
  private readonly router = inject(Router);
  private readonly dress = inject(HOST_DRESS);
  private readonly trail = inject(BreadcrumbService).items;
  private readonly heading = inject(HostTitle).current;
  private readonly backNavigation = inject(BackNavigation);
  private readonly accounting = findApplication('accounting');
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** A record: back to its list, as it was left. A screen of the menu has no way back. */
  protected readonly back = computed(() => {
    const trail = this.trail();
    const parent = trail.at(-2);
    if (trail.length < 3 || !parent?.url) {
      return null;
    }
    const section = this.accounting && findSection(this.accounting, parent.url.split('/')[3] ?? '');
    const isSection = section !== undefined && parent.url.split('/').length === 4;
    if (isSection && !section.withoutBar) {
      return null;
    }
    const target = isSection
      ? { url: `${SCREENS_ROOT}/tableau-de-bord`, label: 'Tableau de bord' }
      : this.backNavigation.target(this.url(), trail, this.accounting, null);
    return (
      target && {
        path: target.url.split(/[?#]/)[0],
        query: this.router.parseUrl(target.url).queryParams,
        label: backLabel(target.label, target.url),
      }
    );
  });

  constructor() {
    const document = inject(DOCUMENT);
    effect(() => {
      this.url();
      const [current, parent] = this.trail().slice(-2).reverse();
      const heading = this.heading();
      const title = heading?.title ?? current?.label ?? '';
      const subtitle = heading?.subtitle || parent?.label || current?.label || '';
      this.dress?.screen(title, subtitle === title ? '' : subtitle, document.location.pathname);
    });
  }
}

/** The server does not answer. */
@Component({
  selector: 'alco-host-unavailable',
  imports: [AlcoCard, AlcoEmptyState],
  template: `
    <alco-card>
      <alco-empty-state
        title="La comptabilité ne répond pas."
        message="Rechargez la page dans un instant."
      />
    </alco-card>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostUnavailable {}

/** No company yet: the host's administrator opens the accounting (backend note 0083). */
@Component({
  selector: 'alco-host-not-open',
  imports: [AlcoCard, AlcoEmptyState],
  template: `
    <alco-card>
      <alco-empty-state
        title="La comptabilité n’est pas encore ouverte."
        message="L’administrateur la prépare avec la commande open_accounting, puis rechargez la page."
      />
    </alco-card>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostNotOpen {}

@Component({
  selector: 'alco-root',
  imports: [RouterOutlet, AlcoToastOutlet],
  template: `
    <router-outlet />
    <alco-toast-outlet />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HostRoot {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly location = inject(LocationStrategy);

  constructor() {
    const open = (event: MouseEvent) => this.openHostLink(event);
    this.document.addEventListener('click', open);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('click', open));
  }

  /** A link of the host's menu to one of these screens: opened without loading the page again. */
  private openHostLink(event: MouseEvent): void {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    const plain =
      event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    if (
      !link ||
      !plain ||
      event.defaultPrevented ||
      (link.target && link.target !== '_self') ||
      link.hasAttribute('download') ||
      link.origin !== this.document.location.origin ||
      link.closest(`#${ROOT_ID}`) ||
      !(this.location instanceof HostLocation)
    ) {
      return;
    }
    const internal = this.location.internal(link.pathname + link.search + link.hash);
    if (internal !== null) {
      event.preventDefault();
      void this.router.navigateByUrl(internal);
    }
  }
}
