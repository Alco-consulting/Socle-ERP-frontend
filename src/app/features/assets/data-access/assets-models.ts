/** A reference of the API: its public id and code. */
export interface CodeRef {
  readonly public_id: string;
  readonly code: string;
}

/** A reference with its name (an account, a category). */
export interface NamedRef extends CodeRef {
  readonly name: string;
}

export type RecordStatus = 'active' | 'inactive';
export type AssetStatus = 'draft' | 'acquired' | 'in_service' | 'disposed' | 'cancelled';
export type DepreciationMethod = 'linear' | 'declining';
export type LineStatus = 'planned' | 'recorded' | 'accounted' | 'superseded' | 'cancelled';
export type DisposalKind = 'sale' | 'scrapping' | 'other';

/** « Durée n Années / Mois »: one depreciation entry a year or a month (note backend 0078). */
export type EntryPeriod = 'year' | 'month';

/** « Modèle d'amortissement » (`AssetsCategory`, note backend 0078). */
export interface AssetCategory {
  readonly public_id: string;
  readonly code: string;
  readonly name: string;
  readonly status: RecordStatus;
  readonly journal: CodeRef | null;
  readonly asset_account: CodeRef | null;
  readonly accumulated_depreciation_account: CodeRef | null;
  readonly depreciation_expense_account: CodeRef | null;
  readonly disposal_value_account: CodeRef | null;
  readonly disposal_proceeds_account: CodeRef | null;
  readonly default_method: DepreciationMethod;
  readonly default_duration_months: number;
  readonly entry_period: EntryPeriod;
  /** « Non amortissable » in %: the residual value proposed for each asset. */
  readonly non_depreciable_rate: string;
}

/** What the model form sends; the code is made from the name, the accounts by the server. */
export interface CategoryWrite {
  readonly name: string;
  readonly journal: string | null;
  readonly default_duration_months: number;
  readonly entry_period: EntryPeriod;
  readonly non_depreciable_rate: string;
}

/** « Amortissement » of an account in the chart (note backend 0078). */
export interface AssetAccountSection {
  readonly account: NamedRef;
  readonly model: NamedRef | null;
  readonly accumulated_depreciation_account: NamedRef | null;
  readonly depreciation_expense_account: NamedRef | null;
}

/** What the account's section sends, by public id (`null`: none). */
export interface AssetAccountSectionWrite {
  readonly model: string | null;
  readonly accumulated_depreciation_account: string | null;
  readonly depreciation_expense_account: string | null;
}

/** « Créer les catégories usuelles »: those created, the names already there (kept). */
export interface DefaultCategories {
  readonly created: readonly AssetCategory[];
  readonly existing: readonly string[];
}

/** Computed by the server, in the reference currency; never stored. */
export interface AssetValues {
  readonly gross_value: string;
  readonly residual_value: string;
  readonly accumulated_depreciation: string;
  readonly accumulated_impairment: string;
  readonly net_book_value: string;
  readonly fully_depreciated: boolean;
}

export interface Asset {
  readonly public_id: string;
  /** Given by the server when the asset is confirmed (« MAT-000001 »). */
  readonly code: string;
  readonly name: string;
  readonly reference: string;
  readonly category: NamedRef;
  /** « Compte d'immobilisation »: the invoice line's, else the model's (note backend 0078). */
  readonly asset_account: NamedRef | null;
  readonly status: AssetStatus;
  readonly acquisition_date: string;
  readonly commissioning_date: string | null;
  readonly disposal_date: string | null;
  readonly currency: string;
  readonly gross_value: string;
  readonly residual_value: string;
  readonly values: AssetValues | null;
  readonly method: DepreciationMethod;
  readonly duration_months: number;
  readonly prorata: 'none' | 'daily';
  readonly residual_rule: 'last_period' | 'exact';
  readonly partner: CodeRef | null;
  readonly reason: string;
  /** The supplier invoice line it was created from (note backend 0077). */
  readonly source_line: SourceLine | null;
}

/** « Factures fournisseurs » of the asset: the invoice line it comes from. */
export interface SourceLine {
  readonly public_id: string;
  readonly entry: string;
  readonly entry_number: string;
  readonly entry_date: string;
  readonly account: NamedRef;
  readonly description: string;
  readonly debit: string;
  readonly credit: string;
}

export interface AssetWrite {
  readonly category: string;
  readonly name: string;
  readonly reference: string;
  readonly acquisition_date: string;
  readonly currency: string;
  readonly gross_value: string;
  /** What the asset is still worth at the end; left out: the model's « Non amortissable ». */
  readonly residual_value?: string;
  readonly asset_account: string | null;
  /** Put in service on « Confirmer »; `null`: the acquisition date. */
  readonly commissioning_date: string | null;
  readonly duration_months: number;
  readonly partner: string | null;
}

export interface AssetQuery {
  readonly search?: string;
  readonly status?: AssetStatus | null;
  /** The supplier invoice's entry: its assets (note backend 0077). */
  readonly sourceEntry?: string | null;
  /** The model's assets: its « Immobilisation(s) » button (note backend 0078). */
  readonly category?: string | null;
  readonly page?: number;
}

export interface DepreciationLine {
  readonly public_id: string;
  readonly sequence: number;
  readonly period_start: string;
  readonly period_end: string;
  readonly amount: string;
  readonly cumulative: string;
  readonly net_value: string;
  readonly status: LineStatus;
  readonly accounting_entry: string | null;
}

/** A version of an asset's plan: the accounting one is posted, the tax one only computed. */
export interface DepreciationPlan {
  readonly public_id: string;
  readonly kind: 'accounting' | 'tax';
  readonly version: number;
  readonly status: 'active' | 'superseded' | 'closed';
  readonly duration_months?: number;
  /** Valeur d'origine − valeur résiduelle. */
  readonly depreciable_base?: string;
  readonly lines: readonly DepreciationLine[];
  /** The lines by year, as the referent's table (note backend 0074). */
  readonly years?: readonly PlanYear[];
  /** One row per depreciation entry, by year or month as the model says (note backend 0078). */
  readonly board?: readonly BoardEntryRow[];
}

/** A row of « Tableau des amortissements »: « 2026 » or « 2026-03 », with its entry. */
export interface BoardEntryRow {
  readonly period: string;
  readonly date: string;
  readonly entry: PlanYear['entry'];
  readonly amount: string;
  readonly cumulative: string;
  readonly net_value: string;
}

/** A year of the board, with its depreciation entry (posted at its date, note backend 0077). */
export interface PlanYear {
  readonly year: number;
  readonly date: string;
  readonly entry: {
    readonly public_id: string;
    readonly entry_number: string;
    readonly status: string;
  } | null;
  readonly amount: string;
  readonly cumulative: string;
  readonly net_value: string;
}

export interface DisposalWrite {
  readonly kind: DisposalKind;
  readonly disposal_date: string;
  readonly reason: string;
  readonly proceeds?: string;
  /** Where a sale's price is due (customer, bank…). */
  readonly proceeds_account?: string;
}

/** What « Calcul des amortissements » sends for a draft (`assets/simulate/`). */
export interface Simulation {
  readonly currency: string;
  readonly base: string;
  readonly start: string;
  readonly method: DepreciationMethod;
  readonly duration_months: number;
  readonly prorata: 'none' | 'daily';
  readonly residual_rule: 'last_period' | 'exact';
  readonly rounding: 'half_up';
}

/** A month of a computed board. */
export interface ScheduleLine {
  readonly period_start: string;
  readonly period_end: string;
  readonly amount: string;
  readonly cumulative: string;
}
