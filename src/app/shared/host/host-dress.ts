import { InjectionToken } from '@angular/core';

import type { BadgeTone } from '../ui/badge/badge';
import type { ButtonVariant } from '../ui/button/button';

/** A date field taken over by the host's own calendar. */
export interface HostCalendar {
  /** The field the user sees, when the calendar draws its own. */
  readonly altInput?: HTMLInputElement;
  setDate(date: string, notify: boolean): void;
  destroy(): void;
}

export type NoticeTone = 'success' | 'info' | 'warning' | 'danger';

export interface NoticeAction {
  readonly label: string;
  readonly run: () => void;
}

/** How the screens dress inside another application, given by its own page (backend note 0083). */
export interface HostDress {
  /** Classes of a button by hierarchy, then those a small one adds, and an icon alone. */
  readonly button: Readonly<Record<ButtonVariant, string>>;
  readonly smallButton: string;
  readonly iconButton: string;
  /** Classes of a state (« Comptabilisée ») by tone. */
  readonly badge: Readonly<Record<BadgeTone, string>>;
  /** Classes of a table's frame, of the table, and of the cells holding a figure, a code, a date. */
  readonly tableFrame: string;
  readonly table: string;
  readonly cell: Readonly<Record<'number' | 'code' | 'date', string>>;
  /** Classes of a card: its frame, its head, its title, its body, its body edge to edge. */
  readonly card: Readonly<Record<'frame' | 'head' | 'title' | 'body' | 'flush', string>>;
  /** Classes of the search field: its box, its glass, its shortcut, its eraser; once filled. */
  readonly search: Readonly<Record<'box' | 'icon' | 'key' | 'clear' | 'filled', string>>;
  /** Classes of a window: its frame, its head, its closing cross, its body, its foot. */
  readonly dialog: Readonly<Record<'frame' | 'head' | 'close' | 'body' | 'foot', string>>;
  /** Classes of an empty list: its block, its pictogram. */
  readonly empty: Readonly<Record<'block' | 'icon', string>>;
  /** Date formats (DatePipe), thousands separator, rows of a page. */
  readonly date: string;
  readonly dateTime: string;
  readonly thousands: string;
  readonly pageSize: number;
  /** Gives a date field the host's calendar; `null` keeps the browser's. */
  calendar(field: HTMLInputElement): HostCalendar | null;
  /** Shows a notice where the host shows its own; `false` leaves it to these screens. */
  notice(message: string, tone: NoticeTone, action?: NoticeAction): boolean;
  /** The open screen: its name and what it belongs to, its address in the host. */
  screen(title: string, subtitle: string, address: string): void;
}

/** `null`: the screens are on their own and keep their own design. */
export const HOST_DRESS = new InjectionToken<HostDress | null>('HOST_DRESS', {
  providedIn: 'root',
  factory: () => null,
});
