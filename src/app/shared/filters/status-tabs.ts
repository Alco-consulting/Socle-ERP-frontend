import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { HOST_DRESS } from '../host/host-dress';

/** One tab: a state of the list's records (`null`: all of them). */
export interface StatusTab {
  readonly id: string | null;
  readonly label: string;
}

/**
 * The states of a list in one click (« Toutes · Brouillons · À valider · Validées »), on top
 * of its toolbar. The page owns the state (its URL) and applies the choice.
 */
@Component({
  selector: 'alco-status-tabs',
  template: `
    <div class="tabs" role="group" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.id) {
        <button
          type="button"
          [class]="classes(tab.id === value())"
          [attr.aria-pressed]="tab.id === value()"
          (click)="selected.emit(tab.id)"
        >
          {{ tab.label }}
        </button>
      }
    </div>
  `,
  styles: `
    @use 'mode';

    :host {
      display: block;
      min-width: 0;
    }
    @if mode.$hosted {
      .tabs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
    } @else {
      /* A segmented control: the segments in a sunken track, the chosen one raised in white. */
      .tabs {
        display: inline-flex;
        max-width: 100%;
        gap: 2px;
        padding: 3px;
        overflow-x: auto;
        border-radius: var(--radius-md);
        background: var(--color-surface-sunken);
        scrollbar-width: none;
      }
      .tab {
        flex: none;
        height: calc(var(--control-height) - 6px);
        padding: 0 var(--space-3);
        border: 0;
        border-radius: var(--radius-sm);
        background: transparent;
        color: var(--color-text-muted);
        font: inherit;
        font-weight: var(--font-weight-medium);
        white-space: nowrap;
        cursor: pointer;
        transition:
          background-color var(--duration-fast) var(--easing-standard),
          box-shadow var(--duration-fast) var(--easing-standard),
          color var(--duration-fast) var(--easing-standard);
      }
      .tab:hover {
        color: var(--color-text);
      }
      .tab:focus-visible {
        outline-offset: calc(-1 * var(--focus-ring-width));
      }
      .tab--active,
      .tab--active:hover {
        background: var(--color-surface);
        box-shadow: var(--shadow-sm);
        color: var(--color-primary-text);
        font-weight: var(--font-weight-semibold);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlcoStatusTabs {
  readonly tabs = input.required<readonly StatusTab[]>();
  /** The current state; `null`: all. */
  readonly value = input<string | null>(null);
  /** Accessible name of the group (« États des écritures »). */
  readonly label = input.required<string>();

  readonly selected = output<string | null>();

  private readonly dress = inject(HOST_DRESS);

  protected classes(active: boolean): string {
    const dress = this.dress;
    if (dress) {
      return `${dress.button[active ? 'primary' : 'secondary']} ${dress.smallButton}`;
    }
    return active ? 'tab tab--active' : 'tab';
  }
}
