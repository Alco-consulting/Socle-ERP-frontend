import { Route, Routes } from '@angular/router';

import { permissionGuard } from '../../core/navigation/app-access.guard';
import { unsavedChangesGuard } from '../../core/navigation/unsaved-changes';
import { ANALYTICS_ROUTES } from '../analytics/analytics.routes';
import { ASSETS_ROUTES } from '../assets/assets.routes';
import { AUDIT_ROUTES } from '../audit/audit.routes';
import { CLOSING_ROUTES } from '../closing/closing.routes';
import { CURRENCIES_ROUTES } from '../currencies/currencies.routes';
import { INVOICING_ROUTES } from '../invoicing/invoicing.routes';
import { LOANS_ROUTES } from '../loans/loans.routes';
import { TAXES_ROUTES } from '../taxes/taxes.routes';
import { TREASURY_ROUTES } from '../treasury/treasury.routes';
import { ACCOUNT_TRANSFER } from './accounts/account-transfer';

const dashboard = () =>
  import('./dashboard/accounting-dashboard').then((m) => m.AccountingDashboardPage);
const ledger = () =>
  import('../reporting/general-ledger/general-ledger-page').then((m) => m.GeneralLedgerPage);

/** An aged balance (`data.aging`: the role) and one partner of it. */
function agedBalance(path: string, label: string, role: 'customer' | 'supplier'): Route {
  return {
    path,
    data: { breadcrumb: label, aging: role },
    children: [
      {
        path: '',
        loadComponent: () =>
          import('../reporting/aging/aged-balance-page').then((m) => m.AgedBalancePage),
      },
      {
        path: ':id',
        // Named after the partner once loaded (BreadcrumbService.nameCurrent).
        data: { breadcrumb: 'Tiers' },
        loadComponent: () =>
          import('../reporting/aging/aged-partner-page').then((m) => m.AgedPartnerPage),
      },
    ],
  };
}

/**
 * A referential list with its creation, record and modification (manage permission);
 * `more`: other screens of the list (its import), placed before the record's `:id`.
 */
function referential(
  path: string,
  label: string,
  newLabel: string,
  recordLabel: string,
  permission: string,
  screens: {
    list: Route['loadComponent'];
    detail: Route['loadComponent'];
    form: Route['loadComponent'];
  },
  more: Routes = [],
): Route {
  return {
    path,
    data: { breadcrumb: label },
    children: [
      { path: '', loadComponent: screens.list },
      {
        path: 'nouveau',
        data: { breadcrumb: newLabel },
        canActivate: [permissionGuard(permission)],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: screens.form,
      },
      ...more,
      {
        path: ':id',
        // Named after the record once loaded (BreadcrumbService.nameCurrent).
        data: { breadcrumb: recordLabel },
        children: [
          { path: '', loadComponent: screens.detail },
          {
            path: 'modifier',
            data: { breadcrumb: 'Modifier' },
            canActivate: [permissionGuard(permission)],
            canDeactivate: [unsavedChangesGuard],
            loadComponent: screens.form,
          },
        ],
      },
    ],
  };
}

/**
 * Comptabilité on the API: dashboard (journals and alerts of `dashboards/`, V2.1), entries
 * (Module 5), lettering (V2.1 A4), due dates and aged balance (V2.1 A5), journals, chart of
 * accounts, fiscal years and periods (Module 4), Trésorerie (Module 6, reconciliation V2.1
 * A6). Analyse and the other domains are still planned screens.
 */
export const ACCOUNTING_ROUTES: Routes = [
  // dashboards.read is the menu link's (catalogue): the screen guard checks it.
  { path: 'tableau-de-bord', data: { breadcrumb: 'Tableau de bord' }, loadComponent: dashboard },
  {
    path: 'ecritures',
    data: { breadcrumb: 'Écritures' },
    loadChildren: () => import('./entries/entry.routes').then((m) => m.ENTRY_ROUTES),
  },
  referential('journaux', 'Journaux', 'Nouveau journal', 'Journal', 'accounting.manage_journals', {
    list: () => import('./journals/journal-list').then((m) => m.JournalListPage),
    detail: () => import('./journals/journal-detail').then((m) => m.JournalDetailPage),
    form: () => import('./journals/journal-form').then((m) => m.JournalFormPage),
  }),
  referential(
    'plan-comptable',
    'Plan comptable',
    'Nouveau compte',
    'Compte',
    'accounting.manage_accounts',
    {
      list: () => import('./accounts/account-list').then((m) => m.AccountListPage),
      detail: () => import('./accounts/account-detail').then((m) => m.AccountDetailPage),
      form: () => import('./accounts/account-form').then((m) => m.AccountFormPage),
    },
    [
      {
        path: 'import',
        data: { breadcrumb: 'Import du plan comptable', transfer: ACCOUNT_TRANSFER },
        canActivate: [permissionGuard('imports_exports.create', 'accounting.manage_accounts')],
        loadComponent: () =>
          import('../transfers/import-page/import-page').then((m) => m.ImportPage),
      },
    ],
  ),
  {
    path: 'configuration/parametres',
    data: { breadcrumb: 'Paramètres comptables' },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('./settings/accounting-settings-page').then((m) => m.AccountingSettingsPage),
  },
  // Lettering (V2.1 A4): lines, proposals, letterings; a lettering's record.
  {
    path: 'lettrage',
    data: { breadcrumb: 'Lettrage' },
    children: [
      {
        path: '',
        loadComponent: () => import('./lettering/lettering-page').then((m) => m.LetteringPage),
      },
      {
        path: ':id',
        // Named after the lettering once loaded (BreadcrumbService.nameCurrent).
        data: { breadcrumb: 'Lettrage' },
        loadComponent: () =>
          import('./lettering/lettering-detail').then((m) => m.LetteringDetailPage),
      },
    ],
  },
  // Due dates (V2.1 A5): installments and pending invoices; an installment, a schedule.
  {
    path: 'echeances',
    data: { breadcrumb: 'Échéances' },
    children: [
      { path: '', loadComponent: () => import('./dues/due-page').then((m) => m.DuePage) },
      {
        path: 'echeanciers/:id',
        // Named after the schedule once loaded (BreadcrumbService.nameCurrent).
        data: { breadcrumb: 'Échéancier' },
        loadComponent: () =>
          import('./dues/due-schedule-detail').then((m) => m.DueScheduleDetailPage),
      },
      {
        path: ':id',
        data: { breadcrumb: 'Échéance' },
        loadComponent: () => import('./dues/due-item-detail').then((m) => m.DueItemDetailPage),
      },
    ],
  },
  // Facturation (note backend 0038): invoices, credit notes, products.
  ...INVOICING_ROUTES,
  // Trésorerie (Module 6; reconciliation V2.1 A6): served among the section's routes.
  ...TREASURY_ROUTES,
  // Taxes as Odoo's screens (Configuration › Taxes): served among the section's routes.
  ...TAXES_ROUTES,
  // Devises as Odoo's screens (Configuration › Devises): the shared catalogue, the rates.
  ...CURRENCIES_ROUTES,
  ...CLOSING_ROUTES,
  // Immobilisations (note backend 0060): served among the section's routes.
  ...ASSETS_ROUTES,
  // Emprunts (note backend 0062): served among the section's routes.
  ...LOANS_ROUTES,
  // Audit › Journal d'audit: served among the section's routes.
  ...AUDIT_ROUTES,
  // Analytique (note backend 0063): served among the section's routes.
  ...ANALYTICS_ROUTES,
  // Analyse › Rapports de tiers: the aged balance (V2.1 A5), customers and suppliers.
  agedBalance('analyse/balance-clients', 'Balance clients', 'customer'),
  agedBalance('analyse/balance-fournisseurs', 'Balance fournisseurs', 'supplier'),
  // Analyse › Balance comptable, as Odoo's (notes backend 0051, 0052).
  {
    path: 'analyse/balance',
    data: { breadcrumb: 'Balance comptable' },
    loadComponent: () => import('../reporting/balance/balance-page').then((m) => m.BalancePage),
  },
  // Analyse › Bilan, assets facing liabilities (note backend 0056); its former address.
  {
    path: 'analyse/bilan',
    data: { breadcrumb: 'Bilan' },
    loadComponent: () =>
      import('../reporting/balance-sheet/balance-sheet-page').then((m) => m.BalanceSheetPage),
  },
  { path: 'analyse/etats-financiers', pathMatch: 'full', redirectTo: 'analyse/bilan' },
  // Analyse › Tableau des flux de trésorerie, SYSCOHADA's rubrics (note backend 0073).
  {
    path: 'analyse/flux-de-tresorerie',
    data: { breadcrumb: 'Tableau des flux de trésorerie' },
    loadComponent: () =>
      import('../reporting/cash-flow/cash-flow-page').then((m) => m.CashFlowPage),
  },
  // Analyse › Compte de résultat, charges facing products (note backend 0055).
  {
    path: 'analyse/resultat',
    data: { breadcrumb: 'Compte de résultat' },
    loadComponent: () =>
      import('../reporting/income-statement/income-statement-page').then(
        (m) => m.IncomeStatementPage,
      ),
  },
  // Analyse › Réévaluation des devises, as Odoo's (note backend 0070).
  {
    path: 'analyse/reevaluation-devises',
    data: { breadcrumb: 'Réévaluation des devises' },
    loadComponent: () => import('./revaluation/revaluation-page').then((m) => m.RevaluationPage),
  },
  // Analyse › Livre-journal: the posted entries in date order, printable (note backend 0068).
  {
    path: 'analyse/livre-journal',
    data: { breadcrumb: 'Livre-journal' },
    loadComponent: () =>
      import('../reporting/journal-book/journal-book-page').then((m) => m.JournalBookPage),
  },
  // Analyse › Grand livre général, as Odoo's (note backend 0053).
  {
    path: 'analyse/grand-livre',
    data: { breadcrumb: 'Grand livre général' },
    loadComponent: ledger,
  },
  // Analyse › Grand livre des partenaires, as Odoo's (note backend 0054): route data `ledger`.
  {
    path: 'analyse/grand-livre-auxiliaire',
    data: { breadcrumb: 'Grand livre des partenaires', ledger: 'partner' },
    loadComponent: ledger,
  },
];
