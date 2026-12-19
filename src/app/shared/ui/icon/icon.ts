import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { HOST_DRESS } from '../../host/host-dress';
import { ICONS, IconName } from './icons';

/**
 * Inline SVG icon from the Alco set. Decorative by default (hidden from assistive
 * technologies); pass `label` when the icon carries meaning on its own.
 */
@Component({
  selector: 'alco-icon',
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="stroke()"
      stroke-linecap="round"
      stroke-linejoin="round"
      [attr.width]="size()"
      [attr.height]="size()"
      [attr.aria-hidden]="label() ? null : 'true'"
      [attr.role]="label() ? 'img' : null"
      [attr.aria-label]="label() || null"
      focusable="false"
    >
      @for (d of paths(); track $index) {
        <path [attr.d]="d" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      line-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlcoIcon {
  readonly name = input.required<IconName>();
  readonly size = input<number>(20);
  readonly label = input<string>('');

  private readonly hosted = inject(HOST_DRESS) !== null;
  protected readonly stroke = computed(() => (this.hosted ? (this.size() >= 24 ? 1.6 : 2) : 1.75));
  protected readonly paths = computed(() => ICONS[this.name()]);
}
