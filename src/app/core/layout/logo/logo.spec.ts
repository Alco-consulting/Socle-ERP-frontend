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

  it('shows the application’s own logo and name', async () => {
    TestBed.inject(Brand).set({
      name: 'NICOTRAM',
      primary_color: null,
      accent_color: null,
      logo: 'data:image/png;base64,iVBORw0KGgo=',
    });

    const logo = await render();

    const images = logo.querySelectorAll('img');
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(logo.textContent?.trim()).toBe('NICOTRAM');
  });

  it('shows the name alone for an application without a logo', async () => {
    TestBed.inject(Brand).set({
      name: 'TRANSPORT',
      primary_color: null,
      accent_color: null,
      logo: null,
    });

    const logo = await render();

    expect(logo.querySelectorAll('img')).toHaveLength(0);
    expect(logo.textContent?.trim()).toBe('TRANSPORT');
  });
});
