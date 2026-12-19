import { OverlayContainer } from '@angular/cdk/overlay';
import { APP_BASE_HREF, LocationStrategy } from '@angular/common';
import { provideHttpClient, withInterceptors, withNoXsrfProtection } from '@angular/common/http';
import {
  ApplicationConfig,
  LOCALE_ID,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';

import { AuthApi } from '../core/auth/auth-api';
import { SessionService } from '../core/auth/session.service';
import { CompanyContextService } from '../core/company/company-context.service';
import { provideAppConfig } from '../core/config/app-config';
import { CsrfToken } from '../core/http/csrf-token';
import { API_INTERCEPTORS } from '../core/http/interceptors';
import { BackNavigation } from '../core/navigation/back-navigation';
import { AlcoTitleStrategy } from '../core/navigation/route-trail';
import { HOST_DRESS, HostDress } from '../shared/host/host-dress';
import { AlcoToastService } from '../shared/ui/toast/toast.service';
import { firstAnswersInterceptor } from './first-answers';
import {
  HostAuthApi,
  HostCsrfToken,
  HostLocation,
  HostNotices,
  HostOverlays,
  HostTabTitle,
} from './host-frame';
import { HOST_PAGE, HostPage } from './host-page';
import { HOST_ROUTES } from './host.routes';

const TIMEOUTS = { requestTimeoutMs: 30_000, uploadTimeoutMs: 120_000 };

/** The screens in another application's page: its address, its session, its dress. */
export function hostConfig(page: HostPage, dress: HostDress): ApplicationConfig {
  return {
    providers: [
      provideBrowserGlobalErrorListeners(),
      { provide: HOST_PAGE, useValue: page },
      { provide: HOST_DRESS, useValue: dress },
      provideAppConfig({ name: 'production', apiBaseUrl: page.api, ...TIMEOUTS }),
      // CSRF stays on: `csrfInterceptor`, with the host's own names.
      provideHttpClient(
        withNoXsrfProtection(),
        withInterceptors([...API_INTERCEPTORS, firstAnswersInterceptor]),
      ),
      provideRouter(
        HOST_ROUTES,
        withComponentInputBinding(),
        withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      ),
      { provide: APP_BASE_HREF, useValue: '/' },
      { provide: LocationStrategy, useClass: HostLocation },
      { provide: CsrfToken, useClass: HostCsrfToken },
      { provide: AuthApi, useClass: HostAuthApi },
      { provide: OverlayContainer, useClass: HostOverlays },
      { provide: Title, useClass: HostTabTitle },
      { provide: AlcoToastService, useClass: HostNotices },
      { provide: TitleStrategy, useClass: AlcoTitleStrategy },
      { provide: LOCALE_ID, useValue: 'fr-FR' },
      provideAppInitializer(() => {
        inject(SessionService);
        inject(CompanyContextService);
        inject(BackNavigation);
      }),
    ],
  };
}
