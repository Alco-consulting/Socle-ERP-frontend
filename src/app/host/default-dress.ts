import type { HostDress } from '../shared/host/host-dress';

/** The usual dress; a host gives only what differs (`window.alcoComptaDress`). */
export const DEFAULT_DRESS: HostDress = {
  button: { primary: 'btn', secondary: 'btn ghost', ghost: 'btn ghost', danger: 'btn danger' },
  smallButton: 'sm',
  iconButton: 'icon-btn',
  badge: {
    neutral: 'badge s-annule',
    info: 'badge s-nouvelle',
    warning: 'badge s-encours',
    success: 'badge s-termine',
    danger: 'badge p-urgente',
    primary: 'badge s-repare',
  },
  tableFrame: 'tbl-wrap',
  table: 'tbl-compact',
  cell: { number: 'cell-mono', code: 'cell-mono', date: 'cell-muted' },
  card: {
    frame: 'card',
    head: 'card-head',
    title: 'card-title',
    body: 'card-body',
    flush: 'card-body no-pad',
  },
  search: {
    box: 'search-box',
    icon: 'search-ico',
    key: 'search-kbd',
    clear: 'search-clear',
    filled: 'has-value',
  },
  dialog: {
    frame: 'modal',
    head: 'modal-head',
    close: 'modal-close',
    body: 'modal-body',
    foot: 'modal-footer',
  },
  empty: { block: 'empty-state', icon: 'empty-state-icon' },
  date: 'dd/MM/yyyy',
  dateTime: 'dd/MM/yyyy HH:mm',
  thousands: '\u00a0',
  pageSize: 50,
  calendar: () => null,
  notice: () => false,
  screen: () => undefined,
};

/** What a host gives: any part of the dress, and any part of its groups. */
export type GivenDress = {
  readonly [K in keyof HostDress]?: HostDress[K] extends (...args: never[]) => unknown
    ? HostDress[K]
    : HostDress[K] extends object
      ? Partial<HostDress[K]>
      : HostDress[K];
};

declare global {
  interface Window {
    alcoComptaDress?: GivenDress;
  }
}

/** The host's dress over the default one, group by group. */
export function completeDress(given: GivenDress = {}): HostDress {
  const complete: Record<string, unknown> = { ...DEFAULT_DRESS };
  for (const [key, value] of Object.entries(given)) {
    const usual = complete[key];
    complete[key] = value && typeof value === 'object' ? { ...(usual as object), ...value } : value;
  }
  return complete as unknown as HostDress;
}
