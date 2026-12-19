import { InjectionToken } from '@angular/core';

import { CurrentUserDto } from '../core/auth/auth-api';

/** The element of the host's page the screens live in. */
export const ROOT_ID = 'comptabilite';

/** What the host's page tells the screens (`alco_compta/screens/page.py`, backend note 0083). */
export interface HostPage {
  /** The address of the screens (`/comptabilite`) and of their API, without final slash. */
  readonly root: string;
  readonly api: string;
  /** The host's own CSRF: its header, its cookie, and the token written in the page. */
  readonly csrf: {
    readonly header: string;
    readonly cookie: string;
    readonly token: string;
  };
  readonly user: CurrentUserDto;
  /** Answers of the API that came with the page, by address. */
  readonly answers: Readonly<Record<string, unknown>>;
}

export const HOST_PAGE = new InjectionToken<HostPage>('HOST_PAGE');

export function readHostPage(document: Document): HostPage {
  const text = document.getElementById(`${ROOT_ID}-page`)?.textContent;
  if (!text) {
    throw new Error(`La page ne contient pas #${ROOT_ID}-page (balise {% compta_screen %}).`);
  }
  return JSON.parse(text) as HostPage;
}
