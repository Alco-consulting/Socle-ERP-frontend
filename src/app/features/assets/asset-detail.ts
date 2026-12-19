import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { toUserError } from '../../core/errors/user-error';
import { requestState } from '../../core/http/request-state';
import { BreadcrumbService } from '../../core/navigation/route-trail';
import { SessionStore } from '../../core/session/session.store';
import { AlcoAmountPipe } from '../../shared/pipes/amount.pipe';
import { AlcoDate } from '../../shared/pipes/date.pipe';
import { subtractDecimals as subtract } from '../../shared/utils/decimal';
import { AlcoButton } from '../../shared/ui/button/button';
import { AlcoConfirmService } from '../../shared/ui/confirm-dialog/confirm-dialog';
import { AlcoErrorState } from '../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../shared/ui/page-header/page-header';
import { AlcoSmartButton } from '../../shared/ui/smart-button/smart-button';
import { AlcoTabPanel, AlcoTabs, TabItem } from '../../shared/ui/tabs/tabs';
import { AlcoToastService } from '../../shared/ui/toast/toast.service';
import { AlcoWorkflowSteps, WorkflowStep } from '../../shared/ui/workflow-steps/workflow-steps';
import { ClosingReasonDialogService } from '../closing/reason-dialog';
import { referencePlaces } from '../currencies/reference-places';
import { ACCOUNTING } from '../invoicing/invoicing-presentation';
import { ASSET_ERRORS, BoardRow, boardOf, durationText, linearRate } from './assets-presentation';
import { AssetsApi } from './data-access/assets-api';
import { DisposeDialogService } from './dispose-dialog';

const STEPS: readonly WorkflowStep[] = [
  { id: 'draft', label: 'Brouillon' },
  { id: 'running', label: 'En cours' },
  { id: 'closed', label: 'Clôturé' },
];

/** One asset as Odoo 20 (note backend 0077): its values, its depreciation board, its invoice. */
@Component({
  selector: 'alco-asset-detail',
  imports: [
    AlcoDate,
    RouterLink,
    AlcoAmountPipe,
    AlcoButton,
    AlcoErrorState,
    AlcoLoading,
    AlcoPageHeader,
    AlcoSmartButton,
    AlcoTabPanel,
    AlcoTabs,
    AlcoWorkflowSteps,
  ],
  templateUrl: './asset-detail.html',
  styleUrl: './asset-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetDetailPage {
  private readonly api = inject(AssetsApi);
  private readonly session = inject(SessionStore);
  private readonly toast = inject(AlcoToastService);
  private readonly confirmService = inject(AlcoConfirmService);
  private readonly reasons = inject(ClosingReasonDialogService);
  private readonly disposals = inject(DisposeDialogService);
  private readonly breadcrumbs = inject(BreadcrumbService);
  private readonly route = inject(ActivatedRoute);
  private readonly assetId = this.route.snapshot.paramMap.get('id') ?? '';

  protected readonly accounting = ACCOUNTING;
  protected readonly places = referencePlaces();
  protected readonly steps = STEPS;
  protected readonly asset = requestState(() => this.api.asset(this.assetId));
  protected readonly plans = requestState(() => this.api.schedule(this.assetId));
  /** The board of a draft, computed by « Calcul des amortissements » (nothing stored). */
  protected readonly simulated = signal<readonly BoardRow[] | null>(null);
  protected readonly tab = signal('asset');
  /** The command running: `confirm`, `compute`, `cancel` or `dispose`. */
  protected readonly busy = signal<string | null>(null);

  protected readonly tabs = computed<readonly TabItem[]>(() => [
    { id: 'asset', label: 'Immobilisation' },
    { id: 'board', label: 'Tableau des amortissements' },
    ...(this.asset.value()?.source_line
      ? [{ id: 'invoices', label: 'Factures fournisseurs' }]
      : []),
  ]);
  protected readonly step = computed(() => {
    const status = this.asset.value()?.status;
    return status === 'draft' ? 'draft' : status === 'disposed' ? 'closed' : 'running';
  });
  /** The accounting plan in force (its last version once closed by a disposal). */
  private readonly plan = computed(() => {
    const accounting = (this.plans.value() ?? []).filter((plan) => plan.kind === 'accounting');
    return accounting.find((plan) => plan.status === 'active') ?? accounting.at(-1) ?? null;
  });
  /** One row per depreciation entry, a year or a month (notes backend 0077, 0078). */
  protected readonly board = computed<readonly BoardRow[]>(() => {
    const plan = this.plan();
    if (plan) {
      return (plan.board ?? plan.years ?? []).map((row) => ({
        date: row.date,
        amount: row.amount,
        cumulative: row.cumulative,
        remaining: subtract(plan.depreciable_base ?? '0', row.cumulative),
        entry: row.entry,
      }));
    }
    return this.simulated() ?? [];
  });
  protected readonly postedCount = computed(
    () => this.board().filter((row) => row.entry && row.entry.status !== 'draft').length,
  );
  protected readonly isDraft = computed(() => this.asset.value()?.status === 'draft');
  protected readonly canEdit = computed(() => this.isDraft() && this.session.can('assets.update'));
  protected readonly canConfirm = computed(
    () => this.isDraft() && this.session.can('assets.activate'),
  );
  protected readonly canDispose = computed(
    () =>
      this.asset.value()?.status === 'in_service' &&
      ['assets.dispose', 'assets.depreciate', 'assets.account'].every((code) =>
        this.session.can(code),
      ),
  );
  protected readonly loadError = computed(() => {
    const error = this.asset.error();
    return error ? toUserError(error, ASSET_ERRORS) : null;
  });

  constructor() {
    // « Pièces comptabilisées » opens the board (`#tableau`).
    this.route.fragment.pipe(takeUntilDestroyed()).subscribe((fragment) => {
      if (fragment === 'tableau') {
        this.tab.set('board');
      }
    });
    effect(() => {
      const asset = this.asset.value();
      if (asset) {
        untracked(() => this.breadcrumbs.nameCurrent(asset.name));
      }
    });
  }

  protected duration(months: number): string {
    return durationText(months);
  }

  protected rate(months: number): string {
    return linearRate(months);
  }

  protected depreciable(gross: string, residual: string): string {
    return subtract(gross, residual);
  }

  /** « Calcul des amortissements » of a draft: the board shown, nothing stored. */
  protected async compute(): Promise<void> {
    const asset = this.asset.value();
    if (!asset) {
      return;
    }
    this.busy.set('compute');
    try {
      const model = await firstValueFrom(this.api.category(asset.category.public_id));
      const lines = await firstValueFrom(
        this.api.simulate({
          currency: asset.currency,
          base: subtract(asset.gross_value, asset.residual_value),
          start: asset.commissioning_date ?? asset.acquisition_date,
          method: asset.method,
          duration_months: asset.duration_months,
          prorata: asset.prorata,
          residual_rule: asset.residual_rule,
          rounding: 'half_up',
        }),
      );
      this.simulated.set(
        boardOf(
          lines,
          subtract(asset.gross_value, asset.residual_value),
          model.entry_period === 'month',
        ),
      );
      this.tab.set('board');
    } catch (failure) {
      const error = toUserError(failure, ASSET_ERRORS);
      this.toast.error(`${error.title} ${error.message}`);
    } finally {
      this.busy.set(null);
    }
  }

  protected async confirm(): Promise<void> {
    const confirmed = await this.confirmService.confirm({
      title: 'Confirmer l’immobilisation ?',
      message:
        'Ses écritures d’amortissement sont créées en brouillon ; chacune est comptabilisée à sa date.',
      confirmLabel: 'Confirmer',
    });
    if (confirmed) {
      await this.run('confirm', async () => {
        await firstValueFrom(this.api.confirm(this.assetId));
        this.toast.success('Immobilisation confirmée.');
        this.tab.set('board');
      });
    }
  }

  protected async cancel(): Promise<void> {
    const reason = await this.reasons.ask({
      title: 'Annuler cette immobilisation ?',
      message: 'Elle reste visible, annulée ; rien n’est comptabilisé.',
      confirmLabel: 'Annuler l’immobilisation',
      tone: 'danger',
    });
    if (reason) {
      await this.run('cancel', async () => {
        await firstValueFrom(this.api.cancel(this.assetId, reason));
        this.toast.success('Immobilisation annulée.');
      });
    }
  }

  protected async dispose(): Promise<void> {
    const asset = this.asset.value();
    const disposal = asset ? await this.disposals.ask(asset.name) : null;
    if (disposal) {
      // The server depreciates up to the date (the last period pro rata) then posts the disposal.
      await this.run('dispose', async () => {
        await firstValueFrom(this.api.dispose(this.assetId, disposal));
        this.toast.success('Immobilisation cédée et comptabilisée.');
      });
    }
  }

  private async run(key: string, action: () => Promise<void>): Promise<void> {
    this.busy.set(key);
    try {
      await action();
    } catch (failure) {
      const error = toUserError(failure, ASSET_ERRORS);
      this.toast.error(`${error.title} ${error.message}`);
    } finally {
      this.busy.set(null);
      this.asset.reload();
      this.plans.reload();
    }
  }
}
