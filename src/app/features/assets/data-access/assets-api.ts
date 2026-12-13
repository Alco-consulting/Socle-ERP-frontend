import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { ApiClient, Paginated } from '../../../core/http/api-client';
import {
  Asset,
  AssetAccountSection,
  AssetAccountSectionWrite,
  AssetCategory,
  AssetQuery,
  AssetWrite,
  CategoryWrite,
  DefaultCategories,
  DepreciationPlan,
  DisposalWrite,
  ScheduleLine,
  Simulation,
} from './assets-models';

export const ASSET_PAGE_SIZE = 50;
const CATEGORY_PAGE_SIZE = 100;

const base = 'assets/';
const id = (value: string) => encodeURIComponent(value);

/** The fixed assets of the API (note backend 0060): categories, assets, their plan, posting. */
@Injectable({ providedIn: 'root' })
export class AssetsApi {
  private readonly api = inject(ApiClient);

  categories(status: 'active' | null = null): Observable<Paginated<AssetCategory>> {
    return this.api.get<Paginated<AssetCategory>>(`${base}categories/`, {
      params: { status, page_size: CATEGORY_PAGE_SIZE },
    });
  }

  category(categoryId: string): Observable<AssetCategory> {
    return this.api.get<AssetCategory>(`${base}categories/${id(categoryId)}/`);
  }

  createCategory(category: CategoryWrite): Observable<AssetCategory> {
    return this.api.post<AssetCategory>(`${base}categories/`, category);
  }

  updateCategory(categoryId: string, changes: Partial<CategoryWrite>): Observable<AssetCategory> {
    return this.api.patch<AssetCategory>(`${base}categories/${id(categoryId)}/`, changes);
  }

  /** « Amortissement » of an account in the chart: its model and accounts (note backend 0078). */
  accountSection(accountId: string): Observable<AssetAccountSection> {
    return this.api.get<AssetAccountSection>(`${base}accounts/${id(accountId)}/`);
  }

  saveAccountSection(
    accountId: string,
    section: AssetAccountSectionWrite,
  ): Observable<AssetAccountSection> {
    return this.api.put<AssetAccountSection>(`${base}accounts/${id(accountId)}/`, section);
  }

  /** « Créer les modèles usuels », with the company's own accounts. */
  createDefaultCategories(): Observable<DefaultCategories> {
    return this.api.post<DefaultCategories>(`${base}categories/defaults/`);
  }

  assets(query: AssetQuery = {}): Observable<Paginated<Asset>> {
    return this.api.get<Paginated<Asset>>(base, {
      params: {
        search: query.search || null,
        status: query.status ?? null,
        category: query.category ?? null,
        source_entry: query.sourceEntry ?? null,
        page: query.page && query.page > 1 ? query.page : null,
        page_size: ASSET_PAGE_SIZE,
      },
    });
  }

  asset(assetId: string): Observable<Asset> {
    return this.api.get<Asset>(`${base}${id(assetId)}/`);
  }

  createAsset(asset: AssetWrite): Observable<Asset> {
    return this.api.post<Asset>(base, asset);
  }

  updateAsset(assetId: string, changes: Partial<AssetWrite>): Observable<Asset> {
    return this.api.patch<Asset>(`${base}${id(assetId)}/`, changes);
  }

  /** Acquired and put in service at once: its plan exists (note backend 0060). */
  confirm(assetId: string): Observable<Asset> {
    return this.api.post<Asset>(`${base}${id(assetId)}/confirm/`, {});
  }

  cancel(assetId: string, reason: string): Observable<Asset> {
    return this.api.post<Asset>(`${base}${id(assetId)}/cancel/`, { reason });
  }

  /** Depreciated up to the date (the last period pro rata), disposed and posted at once. */
  dispose(assetId: string, disposal: DisposalWrite): Observable<unknown> {
    return this.api.post<unknown>(`${base}${id(assetId)}/dispose/`, disposal);
  }

  schedule(assetId: string): Observable<readonly DepreciationPlan[]> {
    return this.api.get<readonly DepreciationPlan[]>(`${base}${id(assetId)}/schedule/`);
  }

  /** « Calcul des amortissements » of a draft: the board computed, nothing stored. */
  simulate(simulation: Simulation): Observable<readonly ScheduleLine[]> {
    return this.api.post<readonly ScheduleLine[]>(`${base}simulate/`, simulation);
  }
}
