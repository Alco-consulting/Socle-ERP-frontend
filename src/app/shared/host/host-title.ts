import { Injectable, signal } from '@angular/core';

export interface ScreenTitle {
  readonly title: string;
  readonly subtitle: string;
}

/** The title a screen's heading gives, for the host's own title bar; `null` without one. */
@Injectable({ providedIn: 'root' })
export class HostTitle {
  private readonly state = signal<ScreenTitle | null>(null);
  readonly current = this.state.asReadonly();

  set(title: ScreenTitle): void {
    this.state.set(title);
  }

  /** The heading left: its title goes with it, unless another one took its place. */
  clear(title: ScreenTitle | null): void {
    if (title && this.state() === title) {
      this.state.set(null);
    }
  }
}
