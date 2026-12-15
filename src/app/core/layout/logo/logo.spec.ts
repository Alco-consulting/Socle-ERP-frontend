import { TestBed } from '@angular/core/testing';

import { Brand } from '../../brand/brand';
import { AlcoLogo } from './logo';

describe('AlcoLogo', () => {
  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(AlcoLogo);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows Alco’s mark and « Alco Consulting » by default', async () => {
    const logo = await render();

    expect(logo.querySelectorAll('img.logo-light, img.logo-dark')).toHaveLength(2);
    expect(logo.querySelector('.name')?.textContent?.trim()).toBe('Alco');
    expect(logo.querySelector('.suffix')?.textContent?.trim()).toBe('Consulting');
  });

  it('shows the client’s logo with the application’s name', async () => {
    TestBed.inject(Brand).set({
      name: 'Produit',
      primary_color: null,
      secondary_color: null,
      logo: '/api/v1/application/logo/?v=0123456789abcdef',
    });

    const logo = await render();

    const images = logo.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute('src')).toBe('/api/v1/application/logo/?v=0123456789abcdef');
    expect(logo.textContent?.trim()).toBe('Produit');
  });

  it('shows the name alone for another application without a logo', async () => {
    TestBed.inject(Brand).set({
      name: 'Produit',
      primary_color: null,
      secondary_color: null,
      logo: null,
    });

    const logo = await render();

    expect(logo.querySelectorAll('img')).toHaveLength(0);
    expect(logo.textContent?.trim()).toBe('Produit');
  });
});
