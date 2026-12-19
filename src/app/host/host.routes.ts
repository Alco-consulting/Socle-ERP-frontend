import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Route, Router, Routes } from '@angular/router';

import { sessionGuard } from '../core/auth/auth.guard';
import { LOGIN_REASON, LoginReason, SessionService } from '../core/auth/session.service';
import { permissionGuard } from '../core/navigation/app-access.guard';
import { APPLICATIONS } from '../core/navigation/applications';
import { unsavedChangesGuard } from '../core/navigation/unsaved-changes';
import { SessionStore } from '../core/session/session.store';
import { partnerListScreen } from '../features/partners/partners.routes';
import { applicationRoute } from '../features/prototype/placeholder-routes';
import { SCREENS } from '../features/prototype/prototype-routes';
import { SCREENS_ROOT, passLikeAPage } from './host-frame';
import { HostNotOpen, HostScreen, HostUnavailable } from './host-screen';

const JUST_LOADED_MS = 5_000;
const NOT_OPEN = '/non-ouverte';

/** The session ended: the page loads again, and the host asks to sign in. */
const askTheHost: CanActivateFn = (route) => {
  const ended: LoginReason = 'session-expiree';
  if (route.queryParamMap.get(LOGIN_REASON) !== ended || performance.now() < JUST_LOADED_MS) {
    return true;
  }
  location.reload();
  return false;
};

/** No company yet: the accounting was never opened, and the same address says so. */
const openedOnly: CanActivateFn = async () => {
  const router = inject(Router);
  const store = inject(SessionStore);
  const signedIn = await inject(SessionService)
    .ensureLoaded()
    .catch(() => false);
  if (!signedIn || store.activeCompany()) {
    return true;
  }
  return new RedirectCommand(router.parseUrl(NOT_OPEN), { skipLocationChange: true });
};

/** Contacts, with the creation that the standalone product keeps in its own application. */
function contacts(): Route {
  const list = partnerListScreen('contacts', 'Contacts', null);
  return {
    ...list,
    children: [
      {
        path: 'nouveau',
        data: { breadcrumb: 'Nouveau contact' },
        canActivate: [permissionGuard('partners.create')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
          import('../features/partners/pages/partner-form/partner-form').then(
            (m) => m.PartnerFormPage,
          ),
      },
      ...(list.children ?? []),
    ],
  };
}

function accountingRoutes(): Routes {
  const own = (SCREENS['accounting'] ?? []).filter((route) => route.path !== 'contacts');
  return APPLICATIONS.filter((app) => app.id === 'accounting').map((app) => {
    const route: Route = { ...applicationRoute(app, [...own, contacts()]), component: HostScreen };
    delete route.loadComponent;
    return route;
  });
}

/** The accounting screens, in the host's page; nothing else of the standalone product. */
export const HOST_ROUTES: Routes = [
  {
    path: 'app',
    canActivate: [sessionGuard, openedOnly],
    canActivateChild: [passLikeAPage],
    children: [
      ...accountingRoutes(),
      { path: 'contacts/nouveau', redirectTo: `${SCREENS_ROOT}/contacts/nouveau` },
      { path: 'contacts/:list/:id', redirectTo: `${SCREENS_ROOT}/contacts/:id` },
      { path: '**', redirectTo: SCREENS_ROOT },
    ],
  },
  { path: NOT_OPEN.slice(1), title: 'Comptabilité', component: HostNotOpen },
  { path: 'login', title: 'Comptabilité', canActivate: [askTheHost], component: HostUnavailable },
  { path: '**', title: 'Comptabilité', component: HostUnavailable },
];
