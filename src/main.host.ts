import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { bootstrapApplication } from '@angular/platform-browser';

import { completeDress } from './app/host/default-dress';
import { readHostPage } from './app/host/host-page';
import { HostRoot } from './app/host/host-screen';
import { hostConfig } from './app/host/host.config';
import { separateThousandsWith } from './app/shared/utils/decimal';

/** The accounting screens inside another application (backend note 0083). */
registerLocaleData(localeFr);

const dress = completeDress(window.alcoComptaDress);
separateThousandsWith(dress.thousands);

bootstrapApplication(HostRoot, hostConfig(readHostPage(document), dress)).catch((error) =>
  console.error(error),
);
