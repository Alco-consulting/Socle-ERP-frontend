import {
  AfterContentInit,
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgControl } from '@angular/forms';

import { HostCalendar, HOST_DRESS } from '../host/host-dress';
import { ALCO_FORM_FIELD, ControlState, FieldControl } from './form-field-token';

/**
 * Styles a native control and wires it to its `<alco-form-field>`: id, label,
 * `aria-describedby` (hint + error), `aria-invalid`.
 * One directive for every native control: `input[alcoInput]`, `textarea[alcoInput]`,
 * `select[alcoSelect]` (AlcoSelect) and `input[type=date][alcoDatePicker]` (AlcoDatePicker).
 */
@Directive({
  selector: 'input[alcoInput], textarea[alcoInput], select[alcoSelect], input[alcoDatePicker]',
  host: {
    class: 'alco-control',
    '[class.alco-control--select]': 'isSelect',
    '[class.alco-num]': 'numeric()',
    '[attr.id]': 'field?.controlId ?? null',
    '[attr.aria-describedby]': 'field?.describedBy() ?? null',
    '[attr.aria-invalid]': 'showsError() ? "true" : null',
    '[attr.aria-required]': 'field?.required() ? "true" : null',
  },
})
export class AlcoInput implements AfterContentInit, FieldControl {
  protected readonly field = inject(ALCO_FORM_FIELD, { optional: true });
  private readonly ngControl = inject(NgControl, { optional: true, self: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly isSelect = this.element.tagName === 'SELECT';
  private readonly dress = inject(HOST_DRESS);
  private calendar: HostCalendar | null = null;
  private calendarDate: string | null = null;

  /** Right-aligned tabular figures (amounts). */
  readonly numeric = input(false);

  readonly state = signal<ControlState>({ invalid: false, touched: false, errors: null });

  constructor() {
    this.field?.registerControl(this);
    if (this.dress && this.element instanceof HTMLInputElement) {
      afterNextRender(() => this.useHostCalendar(this.element as HTMLInputElement));
    }
  }

  ngAfterContentInit(): void {
    // The reactive-forms directive binds its control in ngOnChanges: read it afterwards.
    const control = this.ngControl?.control;
    if (!control) {
      return;
    }
    const sync = () => {
      this.state.set({
        invalid: control.invalid,
        touched: control.touched,
        errors: control.errors,
      });
      this.syncCalendar();
    };
    sync();
    const subscription = control.events.subscribe(sync);
    this.destroyRef.onDestroy(() => subscription.unsubscribe());
  }

  showsError(): boolean {
    const state = this.state();
    return state.invalid && state.touched;
  }

  /** A date field inside another application: its own calendar, the form keeps its value. */
  private useHostCalendar(field: HTMLInputElement): void {
    if (field.type !== 'date') {
      return;
    }
    const calendar = this.dress?.calendar(field) ?? null;
    const shown = calendar?.altInput;
    if (!calendar || !shown) {
      return;
    }
    for (const { name, value } of Array.from(field.attributes)) {
      if (name === 'id' || name.startsWith('aria-') || name.startsWith('_ngcontent')) {
        shown.setAttribute(name, value);
      }
    }
    field.removeAttribute('id');
    shown.addEventListener('blur', () => field.dispatchEvent(new Event('blur')));
    this.calendar = calendar;
    this.destroyRef.onDestroy(() => calendar.destroy());
    this.syncCalendar();
  }

  private syncCalendar(): void {
    const control = this.ngControl?.control;
    const shown = this.calendar?.altInput;
    if (!control || !this.calendar || !shown) {
      return;
    }
    const date = String(control.value ?? '');
    // Only when it changed: drawing the calendar again would swallow a click on a day.
    if (date !== this.calendarDate) {
      this.calendarDate = date;
      this.calendar.setDate(date, false);
    }
    shown.disabled = control.disabled;
    if (this.showsError()) {
      shown.setAttribute('aria-invalid', 'true');
    } else {
      shown.removeAttribute('aria-invalid');
    }
  }
}
