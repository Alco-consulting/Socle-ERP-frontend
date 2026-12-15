import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { envelope, httpMock, provideHttpTesting } from '../http/testing';
import { ALCO_BRAND, Brand, BrandDto, loadBrand } from './brand';

const NICOTRAM: BrandDto = {
  name: 'NICOTRAM',
  primary_color: '#1d2086',
  accent_color: '#dd1a1a',
  logo: 'data:image/png;base64,iVBORw0KGgo=',
};

describe('Brand (the application, told by its server)', () => {
  let brand: Brand;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideHttpTesting() });
    brand = TestBed.inject(Brand);
  });

  afterEach(() => httpMock().verify());

  it('is Alco’s own until the server answers', () => {
    expect(brand.current()).toEqual(ALCO_BRAND);
    expect(brand.isAlco()).toBe(true);
    expect(brand.fullName()).toBe('Alco Consulting');
  });

  it('takes the name and the logo the server gives, asked for no company', async () => {
    const done = firstValueFrom(TestBed.runInInjectionContext(loadBrand));
    const request = httpMock().expectOne('/api/v1/application/');
    request.flush(NICOTRAM);
    await done;

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('X-Company-ID')).toBe(false);
    expect(brand.name()).toBe('NICOTRAM');
    expect(brand.logo()).toBe(NICOTRAM.logo);
    expect(brand.isAlco()).toBe(false);
    expect(brand.fullName()).toBe('NICOTRAM');
  });

  it('stays Alco’s own when the server cannot tell', async () => {
    const done = firstValueFrom(TestBed.runInInjectionContext(loadBrand));
    httpMock()
      .expectOne('/api/v1/application/')
      .flush(envelope('not_found'), { status: 404, statusText: 'Not Found' });
    await done;

    expect(brand.current()).toEqual(ALCO_BRAND);
  });

  it('puts the logo in the browser tab', () => {
    const icon = TestBed.inject(DOCUMENT).createElement('link');
    icon.rel = 'icon';
    icon.type = 'image/svg+xml';
    icon.href = 'favicon.svg';
    TestBed.inject(DOCUMENT).head.prepend(icon);

    brand.set(NICOTRAM);

    expect(icon.getAttribute('href')).toBe(NICOTRAM.logo);
    expect(icon.hasAttribute('type')).toBe(false);
    icon.remove();
  });
});
