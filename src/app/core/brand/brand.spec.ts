import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { envelope, httpMock, provideHttpTesting } from '../http/testing';
import { ALCO_BRAND, Brand, BrandDto, loadBrand, readableOn } from './brand';

const CLIENT: BrandDto = {
  name: 'Produit',
  primary_color: '#14532d',
  secondary_color: '#f59e0b',
  logo: '/api/v1/application/logo/?v=0123456789abcdef',
};

describe('Brand (the application and its client’s charter, told by the server)', () => {
  let brand: Brand;

  const painted = (name: string) =>
    TestBed.inject(DOCUMENT).documentElement.style.getPropertyValue(name);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideHttpTesting() });
    brand = TestBed.inject(Brand);
  });

  afterEach(() => {
    brand.set(ALCO_BRAND);
    httpMock().verify();
  });

  it('is Alco’s own until the server answers', () => {
    expect(brand.current()).toEqual(ALCO_BRAND);
    expect(brand.isAlco()).toBe(true);
    expect(brand.fullName()).toBe('Alco Consulting');
  });

  it('takes the name, the logo and the colours the server gives, asked for no company', async () => {
    const done = firstValueFrom(TestBed.runInInjectionContext(loadBrand));
    const request = httpMock().expectOne('/api/v1/application/');
    request.flush(CLIENT);
    await done;

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('X-Company-ID')).toBe(false);
    expect(brand.name()).toBe('Produit');
    expect(brand.logo()).toBe(CLIENT.logo);
    expect(brand.isAlco()).toBe(false);
    expect(brand.fullName()).toBe('Produit');
    expect(painted('--brand-primary')).toBe('#14532d');
    expect(painted('--brand-secondary')).toBe('#f59e0b');
  });

  it('stays as it was when the server cannot tell', async () => {
    brand.set(CLIENT);

    const done = firstValueFrom(brand.load());
    httpMock()
      .expectOne('/api/v1/application/')
      .flush(envelope('not_found'), { status: 404, statusText: 'Not Found' });
    await done;

    expect(brand.current()).toEqual(CLIENT);
  });

  it('paints nothing without a colour, or with what is not one', () => {
    brand.set(CLIENT);
    brand.set({ ...CLIENT, primary_color: null, secondary_color: 'red; --x: 1' });

    for (const name of ['primary', 'on-primary', 'on-primary-muted', 'plate', 'secondary']) {
      expect(painted(`--brand-${name}`), name).toBe('');
    }
  });

  it('writes in white on a dark colour, in near black on a light one', () => {
    expect(readableOn('#14532d')).toBe('#ffffff');
    expect(readableOn('#1D2086')).toBe('#ffffff');
    expect(readableOn('#fde68a')).toBe('#1a1a1a');
    expect(readableOn('#ffffff')).toBe('#1a1a1a');
  });

  it('puts the logo in the browser tab, and Alco’s icon back without one', () => {
    const icon = TestBed.inject(DOCUMENT).createElement('link');
    icon.rel = 'icon';
    icon.type = 'image/svg+xml';
    icon.href = 'favicon.svg';
    TestBed.inject(DOCUMENT).head.prepend(icon);

    brand.set(CLIENT);

    expect(icon.getAttribute('href')).toBe(CLIENT.logo);
    expect(icon.hasAttribute('type')).toBe(false);

    brand.set({ ...CLIENT, logo: null });

    expect(icon.getAttribute('href')).toBe('favicon.svg');
    icon.remove();
  });
});
