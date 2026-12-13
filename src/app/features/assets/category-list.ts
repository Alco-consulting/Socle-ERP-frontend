import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';

import { toUserError } from '../../core/errors/user-error';
import { requestState } from '../../core/http/request-state';
import { SessionStore } from '../../core/session/session.store';
import { AlcoCell, AlcoTable, TableColumn } from '../../shared/tables/table';
import { AlcoButton } from '../../shared/ui/button/button';
import { AlcoEmptyState } from '../../shared/ui/empty-state/empty-state';
import { AlcoErrorState } from '../../shared/ui/error-state/error-state';
import { AlcoLoading } from '../../shared/ui/loading/loading';
import { AlcoPageHeader } from '../../shared/ui/page-header/page-header';
import { AlcoToastService } from '../../shared/ui/toast/toast.service';
import { trimDecimalZeros } from '../../shared/utils/decimal';
import { ASSET_ERRORS, durationText } from './assets-presentation';
import { AssetsApi } from './data-access/assets-api';
import { AssetCategory } from './data-access/assets-models';

/** Configuration › Modèles d'amortissement (note backend 0078), the usual ones on demand. */
@Component({
  selector: 'alco-asset-category-list',
  imports: [
    RouterLink,
    AlcoButton,
    AlcoCell,
    AlcoEmptyState,
    AlcoErrorState,
    AlcoLoading,
    AlcoPageHeader,
    AlcoTable,
  ],
  templateUrl: './category-list.html',
  styleUrl: './assets-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssetCategoryListPage {
  private readonly api = inject(AssetsApi);
  private readonly toast = inject(AlcoToastService);
  private readonly session = inject(SessionStore);

  protected readonly canManage = computed(() => this.session.can('assets.manage_categories'));
  protected readonly creatingDefaults = signal(false);
  protected readonly categories = requestState(() =>
    this.api.categories().pipe(map((page) => page.results)),
  );
  protected readonly columns: readonly TableColumn[] = [
    { key: 'name', label: 'Nom' },
    { key: 'duration', label: 'Durée', width: '9rem' },
    { key: 'period', label: 'Écritures', width: '8rem', hideBelow: 'tablet' },
    { key: 'share', label: 'Non amortissable', width: '9rem', numeric: true, hideBelow: 'tablet' },
  ];
  protected readonly rowId = (row: AssetCategory) => row.public_id;
  protected readonly loadError = computed(() => {
    const error = this.categories.error();
    return error ? toUserError(error, ASSET_ERRORS) : null;
  });

  protected durationOf(row: AssetCategory): string {
    return durationText(row.default_duration_months);
  }

  protected periodOf(row: AssetCategory): string {
    return row.entry_period === 'month' ? 'Par mois' : 'Par année';
  }

  protected shareOf(row: AssetCategory): string {
    return `${trimDecimalZeros(row.non_depreciable_rate, 0).replace('.', ',')} %`;
  }

  protected async createDefaults(): Promise<void> {
    this.creatingDefaults.set(true);
    try {
      const result = await firstValueFrom(this.api.createDefaultCategories());
      const created = result.created.length;
      this.toast.success(
        created === 0
          ? 'Les modèles usuels existent déjà.'
          : `${created} modèle${created > 1 ? 's' : ''} créé${created > 1 ? 's' : ''}.`,
      );
      this.categories.reload();
    } catch (failure) {
      const error = toUserError(failure, ASSET_ERRORS);
      this.toast.error(`${error.title} ${error.message}`);
    } finally {
      this.creatingDefaults.set(false);
    }
  }
}
