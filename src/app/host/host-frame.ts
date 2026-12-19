import { OverlayContainer } from '@angular/cdk/overlay';
import { APP_BASE_HREF, DOCUMENT, PathLocationStrategy, PlatformLocation } from '@angular/common';
import { ApplicationRef, Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import {
  CanActivateChildFn,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
} from '@angular/router';
import { Observable, filter, firstValueFrom, of } from 'rxjs';

import { AuthApi, CurrentUserDto } from '../core/auth/auth-api';
import { CsrfToken, readCookie } from '../core/http/csrf-token';
import { HOST_DRESS } from '../shared/host/host-dress';
import { AlcoToastService, Toast, ToastTone } from '../shared/ui/toast/toast.service';
import { HOST_PAGE, ROOT_ID } from './host-page';

/** Where the accounting screens live in their own routes; the host serves them at its root. */
export const SCREENS_ROOT = '/app/comptabilite';

/** `/comptabilite/ventes/?page=2` is under `/comptabilite`; `/comptabilites/` is not. */
function below(url: string, root: string): string | null {
  return url.startsWith(root) && /^([/?#]|$)/.test(url.slice(root.length))
    ? url.slice(root.length)
    : null;
}

function withFinalSlash(url: string): string {
  const end = url.search(/[?#]/);
  const path = end < 0 ? url : url.slice(0, end);
  return path.endsWith('/') ? url : `${path}/${url.slice(path.length)}`;
}

/** The addresses of the host (`/comptabilite/…/`), without changing anything in the screens. */
@Injectable()
export class HostLocation extends PathLocationStrategy {
  private readonly root = inject(HOST_PAGE).root;

  constructor() {
    super(inject(PlatformLocation), inject(APP_BASE_HREF));
  }

  override path(includeHash = false): string {
    const path = super.path(includeHash);
    return this.internal(path) ?? path;
  }

  override prepareExternalUrl(internal: string): string {
    const rest = below(internal, SCREENS_ROOT);
    return super.prepareExternalUrl(withFinalSlash(rest === null ? internal : this.root + rest));
  }

  /** The screens' own address of one of the host's (no final slash), `null` if not theirs. */
  internal(external: string): string | null {
    const rest = below(external, this.root);
    return rest === null ? null : (SCREENS_ROOT + rest).replace(/\/+(?=[?#]|$)/, '');
  }
}

/** The host's own CSRF protection: its cookie when it may be read, else the page's token. */
@Injectable()
export class HostCsrfToken extends CsrfToken {
  private readonly names = inject(HOST_PAGE).csrf;
  private readonly page = inject(DOCUMENT);

  override readonly header: string = this.names.header;

  override token(): Observable<string | null> {
    return of(readCookie(this.page, this.names.cookie) ?? this.names.token);
  }

  override refresh(): Observable<string | null> {
    return this.token();
  }
}

/** The connected user: the host's, told by its page (it has its own sign-in). */
@Injectable()
export class HostAuthApi extends AuthApi {
  private readonly user = inject(HOST_PAGE).user;

  override me(): Observable<CurrentUserDto> {
    return of(this.user);
  }
}

/** Windows and menus open inside the screens' element: they get its dress. */
@Injectable()
export class HostOverlays extends OverlayContainer {
  protected override _createContainer(): void {
    super._createContainer();
    const root = this._document.getElementById(ROOT_ID);
    if (root && this._containerElement) {
      root.appendChild(this._containerElement);
    }
  }
}

/** The tab's title, as the host writes it: « Factures — <its name> ». */
@Injectable()
export class HostTabTitle extends Title {
  private readonly product: string;

  constructor() {
    const document = inject(DOCUMENT);
    super(document);
    this.product = document.title.split(' — ').at(-1) ?? '';
  }

  override setTitle(title: string): void {
    super.setTitle([title.split(' · ')[0], this.product].filter(Boolean).join(' — '));
  }
}

/** Notices (« Facture enregistrée »): where the host shows its own, else these screens'. */
@Injectable()
export class HostNotices extends AlcoToastService {
  private readonly dress = inject(HOST_DRESS);

  override show(
    tone: ToastTone,
    message: string,
    options: Pick<Toast, 'action' | 'actionLabel'> = {},
  ): number {
    const action =
      options.action && options.actionLabel
        ? { label: options.actionLabel, run: options.action }
        : undefined;
    return this.dress?.notice(message, tone, action) ? 0 : super.show(tone, message, options);
  }
}

const ENDS = [NavigationEnd, NavigationCancel, NavigationError, NavigationSkipped];
let passing = false;

/** The screen left stays shown until the next one is complete, as between two pages. */
export const passLikeAPage: CanActivateChildFn = () => {
  const page = inject(DOCUMENT);
  const router = inject(Router);
  const application = inject(ApplicationRef);
  if (passing || !router.navigated || !('startViewTransition' in page)) {
    return true;
  }
  passing = true;
  const arrival = firstValueFrom(
    router.events.pipe(filter((event) => ENDS.some((end) => event instanceof end))),
  );
  return new Promise<boolean>((proceed) => {
    const passage = page.startViewTransition(async () => {
      proceed(true);
      await arrival;
      await application.whenStable();
    });
    for (const step of [passage.ready, passage.updateCallbackDone]) {
      step.catch(() => undefined);
    }
    passage.finished.catch(() => undefined).finally(() => (passing = false));
  });
};
