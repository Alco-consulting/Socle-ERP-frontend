import { Routes } from '@angular/router';

import { permissionGuard } from '../../core/navigation/app-access.guard';
import { unsavedChangesGuard } from '../../core/navigation/unsaved-changes';

const assetForm = () => import('./asset-form').then((m) => m.AssetFormPage);
const categoryForm = () => import('./category-form').then((m) => m.AssetCategoryFormPage);

/**
 * Comptabilité › Actif & passif › Immobilisations (notes backend 0060, 0077, 0078): assets, models. Paths
 * start with the section's (`immobilisations/…`), whose guard checks `assets.read`.
 */
export const ASSETS_ROUTES: Routes = [
  {
    path: 'immobilisations/actifs',
    data: { breadcrumb: 'Immobilisations' },
    children: [
      { path: '', loadComponent: () => import('./asset-list').then((m) => m.AssetListPage) },
      {
        path: 'nouvelle',
        data: { breadcrumb: 'Nouvelle immobilisation' },
        canActivate: [permissionGuard('assets.create')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: assetForm,
      },
      {
        path: ':id',
        // Named after the asset once loaded (BreadcrumbService.nameCurrent).
        data: { breadcrumb: 'Immobilisation' },
        children: [
          {
            path: '',
            loadComponent: () => import('./asset-detail').then((m) => m.AssetDetailPage),
          },
          {
            path: 'modifier',
            data: { breadcrumb: 'Modifier' },
            canActivate: [permissionGuard('assets.update')],
            canDeactivate: [unsavedChangesGuard],
            loadComponent: assetForm,
          },
        ],
      },
    ],
  },
  {
    path: 'immobilisations/modeles',
    data: { breadcrumb: 'Modèles d’amortissement' },
    children: [
      {
        path: '',
        loadComponent: () => import('./category-list').then((m) => m.AssetCategoryListPage),
      },
      {
        path: 'nouvelle',
        data: { breadcrumb: 'Nouveau modèle' },
        canActivate: [permissionGuard('assets.manage_categories')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: categoryForm,
      },
      {
        path: ':id',
        data: { breadcrumb: 'Modèle' },
        canDeactivate: [unsavedChangesGuard],
        loadComponent: categoryForm,
      },
    ],
  },
];
