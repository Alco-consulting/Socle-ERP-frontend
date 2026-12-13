import { ErrorCatalog } from '../../core/errors/user-error';
import { BadgeTone } from '../../shared/ui/badge/badge';
import { IconName } from '../../shared/ui/icon/icons';
import { subtractDecimals, sumDecimals } from '../../shared/utils/decimal';
import { AssetStatus, DisposalKind, PlanYear, ScheduleLine } from './data-access/assets-models';

/** Words and look of the assets API's values: no state is decided here. */

export interface Look {
  readonly label: string;
  readonly tone: BadgeTone;
  readonly icon: IconName;
}

export const ASSET_STATUS: Readonly<Record<AssetStatus, Look>> = {
  draft: { label: 'Brouillon', tone: 'neutral', icon: 'edit' },
  acquired: { label: 'Acquise', tone: 'info', icon: 'check' },
  in_service: { label: 'En cours', tone: 'primary', icon: 'check' },
  disposed: { label: 'Clôturé', tone: 'success', icon: 'upload' },
  cancelled: { label: 'Annulée', tone: 'neutral', icon: 'close' },
};

export const DISPOSAL_KINDS: readonly { id: DisposalKind; label: string }[] = [
  { id: 'sale', label: 'Vente' },
  { id: 'scrapping', label: 'Mise au rebut' },
];

/** The linear rate, 1 / n: « 20 % » for 5 years (note backend 0074). */
export function linearRate(months: number | null | undefined): string {
  if (!months || months < 1) {
    return '';
  }
  const rate = Math.round((1200 / months) * 100) / 100;
  return `${String(rate).replace('.', ',')} %`;
}

/** « 5 ans », « 3 ans et 6 mois », « 18 mois ». */
export function durationText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) {
    return `${rest} mois`;
  }
  const yearText = `${years} an${years > 1 ? 's' : ''}`;
  return rest === 0 ? yearText : `${yearText} et ${rest} mois`;
}

export const ASSET_ERRORS: ErrorCatalog = {
  assets_category_code_exists: {
    title: 'Ce code de modèle existe déjà.',
    message: 'Choisissez un autre code.',
  },
  assets_category_inactive: {
    title: 'Le modèle d’amortissement est désactivé.',
    message: 'Choisissez un modèle actif.',
  },
  assets_value_invalid: {
    title: 'La valeur n’est pas valable.',
    message: 'La valeur doit être positive, avec les décimales de la devise.',
  },
  assets_invalid_transition: {
    title: 'Cette action n’est plus possible.',
    message: 'L’immobilisation a changé entre-temps : la page est rechargée.',
  },
  assets_asset_not_editable: {
    title: 'L’immobilisation est confirmée.',
    message: 'Seule une immobilisation en brouillon se modifie.',
  },
  assets_account_missing: {
    title: 'Un compte d’amortissement manque.',
    message:
      'Renseignez la section « Amortissement » du compte d’immobilisation, puis recommencez.',
  },
  assets_journal_missing: {
    title: 'Le modèle n’a pas de journal.',
    message: 'Choisissez un journal pour le modèle, puis recommencez.',
  },
  assets_category_template_not_found: {
    title: 'Pas de modèles usuels pour ce pays.',
    message: 'Créez vos modèles un à un.',
  },
  assets_depreciation_pending: {
    title: 'Des dotations restent à comptabiliser.',
    message: 'Comptabilisez les dotations jusqu’à la date de cession, puis recommencez.',
  },
};

/** A row of « Tableau des amortissements »: a year or a month, its entry once confirmed. */
export interface BoardRow {
  readonly date: string;
  readonly amount: string;
  readonly cumulative: string;
  /** « Valeur amortissable » left after the row. */
  readonly remaining: string;
  readonly entry: PlanYear['entry'];
}

/** A computed board (`simulate/`) by year, or by month, as the board of a confirmed asset. */
export function boardOf(
  lines: readonly ScheduleLine[],
  base: string,
  monthly = false,
): readonly BoardRow[] {
  const years = new Map<string, ScheduleLine[]>();
  for (const line of lines) {
    const key = line.period_end.slice(0, monthly ? 7 : 4);
    years.set(key, [...(years.get(key) ?? []), line]);
  }
  return [...years.values()].map((months) => {
    const last = months[months.length - 1];
    return {
      date: last.period_end,
      amount: sumDecimals(months.map((month) => month.amount)),
      cumulative: last.cumulative,
      remaining: subtractDecimals(base, last.cumulative),
      entry: null,
    };
  });
}
