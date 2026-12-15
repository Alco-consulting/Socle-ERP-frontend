import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { Brand } from '../../../core/brand/brand';
import {
  clearCookie,
  envelope,
  httpMock,
  provideHttpTesting,
  setCookie,
} from '../../../core/http/testing';
import { UnsavedChangesService } from '../../../core/navigation/unsaved-changes';
import { SessionStore } from '../../../core/session/session.store';
import { openTestSession } from '../../../core/session/testing';
import { AlcoToastService } from '../../../shared/ui/toast/toast.service';
import { Company } from '../data-access/settings-api';
import { CompanyPage } from './company-page';

/** Paramètres › Société: the company's charter (backend note 0080), saved with its record. */
const COMPANY: Company = {
  public_id: 'c1',
  legal_name: 'Société test SARL',
  trade_name: 'Société test',
  country: 'GN',
  reference_currency: 'GNF',
  status: 'active',
  registration_number: '',
  tax_identifier: '',
  address: '',
  city: 'Conakry',
  phone: '',
  email: '',
  accounting_framework: 'SYSCOHADA',
  number_format: 'space_comma',
  date_format: 'DD/MM/YYYY',
  primary_color: '#14532d',
  secondary_color: '',
  logo: '/api/v1/companies/c1/logo/?v=0123456789abcdef',
  created_at: '2026-01-05T08:00:00Z',
};
const EDIT = ['companies.read', 'companies.update'];
const COMPANY_URL = '/api/v1/companies/c1/';
const LOGO_URL = '/api/v1/companies/c1/logo/';
const APPLICATION_URL = '/api/v1/application/';

/** Lets the promises of a saved answer go on before the page is read. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const image = (name = 'logo.png', type = 'image/png', size = 8) =>
  new File([new Uint8Array(size)], name, { type });

describe('CompanyPage (the charter: logo and colours)', () => {
  const revoke = vi.fn();

  beforeEach(() => {
    setCookie('XSRF-TOKEN', 'tok');
    revoke.mockClear();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:chosen'), revokeObjectURL: revoke });
  });

  afterEach(() => {
    httpMock().verify();
    clearCookie('XSRF-TOKEN');
  });

  async function open(permissions: readonly string[] = EDIT, company: Company = COMPANY) {
    TestBed.configureTestingModule({
      providers: [...provideHttpTesting(), provideRouter([{ path: '', component: CompanyPage }])],
    });
    openTestSession(TestBed.inject(SessionStore), { permissions });
    const harness = await RouterTestingHarness.create('/');
    const element = harness.routeNativeElement!;
    const stable = async () => {
      await settle();
      await harness.fixture.whenStable();
    };
    httpMock().expectOne(COMPANY_URL).flush(company);
    await stable();

    const find = (label: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === label,
      );
    const click = async (label: string) => {
      const button = find(label);
      if (!button) {
        throw new Error(`No button « ${label} »`);
      }
      button.click();
      await stable();
    };
    const field = (name: string) =>
      element.querySelector<HTMLInputElement>(`input[formControlName="${name}"]`)!;
    const type = async (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await stable();
    };
    const swatch = (label: string) =>
      element.querySelector<HTMLInputElement>(`input[type=color][aria-label="${label}"]`)!;
    const choose = async (file: File) => {
      const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await stable();
    };
    const logo = () => element.querySelector('.logo-preview img')?.getAttribute('src') ?? null;
    const save = async () => {
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await stable();
    };
    return { harness, element, stable, find, click, field, type, swatch, choose, logo, save };
  }

  /** The server's charter, asked again once it changed. */
  function answerBrand(logo: string | null): void {
    httpMock()
      .expectOne(APPLICATION_URL)
      .flush({ name: 'Alco', primary_color: '#1d2086', secondary_color: null, logo });
  }

  const messages = () =>
    TestBed.inject(AlcoToastService)
      .toasts()
      .map((toast) => toast.message);

  it('shows the company’s logo and colours', async () => {
    const page = await open();

    expect(page.logo()).toBe(COMPANY.logo);
    expect(page.field('primary_color').value).toBe('#14532d');
    expect(page.swatch('Choisir la couleur principale').value).toBe('#14532d');
    expect(page.field('secondary_color').value).toBe('');
    expect(page.swatch('Choisir la couleur secondaire').value).toBe('#ffffff');
    expect(page.find('Annuler')).toBeUndefined();
  });

  it('keeps the picker and the code in step, and sends the colours changed alone', async () => {
    const page = await open();

    await page.type(page.field('primary_color'), '#1D2086');
    expect(page.swatch('Choisir la couleur principale').value).toBe('#1d2086');
    await page.type(page.swatch('Choisir la couleur secondaire'), '#dd1a1a');
    expect(page.field('secondary_color').value).toBe('#dd1a1a');
    expect(page.find('Annuler')).toBeDefined();

    await page.save();
    const request = httpMock().expectOne(COMPANY_URL);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({
      primary_color: '#1d2086',
      secondary_color: '#dd1a1a',
    });
    request.flush({ ...COMPANY, primary_color: '#1d2086', secondary_color: '#dd1a1a' });
    await page.stable();

    // The sign-in page and the top bar take them at once, without reloading the page.
    answerBrand(COMPANY.logo);
    expect(TestBed.inject(Brand).current().primary_color).toBe('#1d2086');
    expect(messages()).toEqual(['Fiche de la société enregistrée.']);
    expect(page.find('Annuler')).toBeUndefined();
  });

  it('asks nothing of the brand when the charter did not change', async () => {
    const page = await open();

    await page.type(page.field('city'), 'Kindia');
    await page.save();
    httpMock()
      .expectOne(COMPANY_URL)
      .flush({ ...COMPANY, city: 'Kindia' });
    await page.stable();

    httpMock().expectNone(APPLICATION_URL);
  });

  it('refuses a colour which is not one', async () => {
    const page = await open();

    await page.type(page.field('primary_color'), 'bleu');
    await page.save();

    expect(page.element.textContent).toContain('Saisissez une couleur au format #1d2086.');
    httpMock().expectNone(COMPANY_URL);
  });

  it('sends the logo chosen when the page is saved', async () => {
    const page = await open(EDIT, { ...COMPANY, logo: null });
    expect(page.element.querySelector('.logo-preview')?.textContent).toContain('Aucun logo');

    await page.choose(image());
    expect(page.logo()).toBe('blob:chosen');
    expect(TestBed.inject(UnsavedChangesService).hasChanges()).toBe(true);
    httpMock().expectNone(LOGO_URL);

    await page.save();
    const request = httpMock().expectOne(LOGO_URL);
    expect(request.request.method).toBe('PUT');
    expect(((request.request.body as FormData).get('file') as File).name).toBe('logo.png');
    request.flush({ ...COMPANY, logo: `${LOGO_URL}?v=fedcba9876543210` });
    await page.stable();

    answerBrand('/api/v1/application/logo/?v=fedcba9876543210');
    expect(page.logo()).toBe(`${LOGO_URL}?v=fedcba9876543210`);
    expect(revoke).toHaveBeenCalledWith('blob:chosen');
    expect(TestBed.inject(UnsavedChangesService).hasChanges()).toBe(false);
    expect(messages()).toEqual(['Fiche de la société enregistrée.']);
  });

  it('removes the logo when the page is saved; « Annuler » keeps it', async () => {
    const page = await open();

    await page.click('Retirer le logo');
    expect(page.logo()).toBeNull();
    await page.click('Annuler');
    expect(page.logo()).toBe(COMPANY.logo);

    await page.click('Retirer le logo');
    await page.save();
    const request = httpMock().expectOne(LOGO_URL);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    await page.stable();

    answerBrand(null);
    expect(page.logo()).toBeNull();
    expect(page.find('Retirer le logo')).toBeUndefined();
    expect(page.find('Annuler')).toBeUndefined();
  });

  it.each([
    ['a drawing with scripts', image('logo.svg', 'image/svg+xml')],
    ['a heavy image', image('logo.png', 'image/png', 1024 * 1024 + 1)],
  ])('refuses %s without sending it', async (_, file) => {
    const page = await open();

    await page.choose(file);

    expect(page.element.querySelector('.logo-error')?.textContent).toContain(
      'Choisissez une image PNG, JPEG ou WebP, 1 Mo au plus.',
    );
    expect(page.logo()).toBe(COMPANY.logo);
    expect(page.find('Annuler')).toBeUndefined();
  });

  it('says why the server refuses the image, and keeps it to try again', async () => {
    const page = await open();
    await page.choose(image());

    await page.save();
    httpMock()
      .expectOne(LOGO_URL)
      .flush(envelope('company_logo_rejected'), { status: 400, statusText: 'Bad Request' });
    await page.stable();

    expect(page.element.querySelector('alco-error-state')?.textContent).toContain('PNG');
    expect(page.logo()).toBe('blob:chosen');
    expect(messages()).toEqual([]);
    httpMock().expectNone(APPLICATION_URL);
  });

  it('shows the colours saved at once, even when the image is refused', async () => {
    const page = await open();
    await page.choose(image());
    await page.type(page.field('primary_color'), '#1d2086');

    await page.save();
    httpMock()
      .expectOne(COMPANY_URL)
      .flush({ ...COMPANY, primary_color: '#1d2086' });
    await page.stable();
    httpMock()
      .expectOne(LOGO_URL)
      .flush(envelope('company_logo_rejected'), { status: 400, statusText: 'Bad Request' });
    await page.stable();

    answerBrand(COMPANY.logo);
    expect(TestBed.inject(Brand).current().primary_color).toBe('#1d2086');
    expect(page.field('primary_color').value).toBe('#1d2086');
    expect(page.logo()).toBe('blob:chosen');
    expect(messages()).toEqual([]);
  });

  it('is shown, not changed, without companies.update', async () => {
    const page = await open(['companies.read']);

    expect(page.logo()).toBe(COMPANY.logo);
    expect(page.find('Choisir un logo')).toBeUndefined();
    expect(page.find('Retirer le logo')).toBeUndefined();
    expect(page.swatch('Choisir la couleur principale').disabled).toBe(true);
    expect(page.swatch('Choisir la couleur principale').value).toBe('#14532d');
    expect(page.field('primary_color').disabled).toBe(true);
  });
});
