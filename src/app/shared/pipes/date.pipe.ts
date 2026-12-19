import { formatDate } from '@angular/common';
import { LOCALE_ID, Pipe, PipeTransform, inject } from '@angular/core';

import { HOST_DRESS } from '../host/host-dress';

/** What is written of a moment: its day; its day and time, in a sentence or in a column. */
export type DateKind = 'day' | 'time' | 'stamp';

const FORMATS: Readonly<Record<DateKind, string>> = {
  day: 'dd/MM/yyyy',
  time: 'dd/MM/yyyy à HH:mm',
  stamp: 'dd/MM/yyyy HH:mm',
};

/** A date as the screens write it, or as the application they live in does. */
@Pipe({ name: 'alcoDate' })
export class AlcoDate implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);
  private readonly dress = inject(HOST_DRESS);

  transform(value: string | Date | null | undefined, kind: DateKind = 'day'): string | null {
    if (!value) {
      return null;
    }
    const host = kind === 'day' ? this.dress?.date : this.dress?.dateTime;
    return formatDate(value, host ?? FORMATS[kind], this.locale);
  }
}
