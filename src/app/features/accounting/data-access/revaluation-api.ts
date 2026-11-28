import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiClient } from '../../../core/http/api-client';

/** `AccountingRevaluedLine`: an open line kept in a currency, at the closing rate. */
export interface RevaluedLine {
  readonly line: string;
  readonly entry: string;
  readonly entry_number: string;
  readonly entry_date: string;
  readonly account: string;
  readonly partner: string | null;
  readonly currency: string;
  readonly open_foreign: string;
  readonly historical: string;
  readonly rate: string;
  readonly rate_date: string;
  readonly revalued: string;
  /** For the company: positive a latent gain (479), negative a latent loss (478). */
  readonly effect: string;
}

/** `AccountingRevaluation`: what the closing rates would post (note backend 0070). */
export interface Revaluation {
  readonly date: string;
  readonly lines: readonly RevaluedLine[];
  /** Currencies without any rate on or before the date: posting is refused. */
  readonly missing: readonly string[];
  readonly latent_gain: string;
  readonly latent_loss: string;
  /** The provision already on 194. */
  readonly provision_before: string;
}

export interface RevaluationEntry {
  readonly public_id: string;
  readonly entry_number: string;
  readonly entry_date: string;
  readonly description: string;
}

export interface RevaluationResult {
  readonly revaluation: Revaluation;
  readonly entries: readonly RevaluationEntry[];
}

/** Odoo's « Réévaluation des devises » (`accounting/exchange-revaluation/`, note backend 0070). */
@Injectable({ providedIn: 'root' })
export class RevaluationApi {
  private readonly api = inject(ApiClient);

  /** `accounting.read`: nothing is written. */
  preview(date: string): Observable<Revaluation> {
    return this.api.get<Revaluation>('accounting/exchange-revaluation/', { params: { date } });
  }

  /** `accounting.validate`: the differences, their reversal the next day, the provision. */
  post(date: string): Observable<RevaluationResult> {
    return this.api.post<RevaluationResult>('accounting/exchange-revaluation/post/', { date });
  }
}
