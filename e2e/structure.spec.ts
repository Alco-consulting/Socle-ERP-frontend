import { Page } from '@playwright/test';

import { COMPANY_A, PROFILES, expect, test } from './support/fake-api';

const tiles = (page: Page) => page.locator('.tile-label');
const moduleNav = (page: Page) => page.getByRole('navigation', { name: 'Navigation Comptabilité' });
const breadcrumb = (page: Page) => page.getByRole('navigation', { name: 'Fil d’Ariane' });

/** Opens a menu of Comptabilité (« Analyse ▾ ») and returns its open menu. */
async function openMenu(page: Page, menu: string) {
  await moduleNav(page).getByRole('button', { name: menu, exact: true }).click();
  return page.getByRole('menu');
}

async function openFrom(page: Page, menu: string, label: string) {
  await (
    await openMenu(page, menu)
  )
    .getByRole('menuitemradio', { name: label, exact: true })
    .click();
}

test.describe('Lanceur : Reporting n’est plus une application', () => {
  test('exactly five applications, no Reporting, no financial domain nor Import / Export', async ({
    page,
    api,
  }) => {
    api.withGlobalPermissions('users.read'); // administrator
    await page.goto('/');
    await expect(tiles(page)).toHaveText([
      'Comptabilité',
      'Contacts',
      'Documents',
      'Tableau de bord',
      'Paramètres',
    ]);
    for (const label of [
      'Reporting',
      'Trésorerie',
      'Immobilisations',
      'Emprunts',
      'Taxes',
      'Analytique',
      'Audit',
    ]) {
      await expect(tiles(page).filter({ hasText: new RegExp(`^${label}$`) })).toHaveCount(0);
    }
    await expect(page.getByText(/Imports? \/ Exports?/)).toHaveCount(0);
  });

  test('former Reporting URLs lead to Comptabilité › Analyse', async ({ page }) => {
    await page.goto('/app/reporting/balance');
    await expect(page).toHaveURL(/\/app\/comptabilite\/analyse\/balance$/);
    await expect(breadcrumb(page)).toHaveText(/Comptabilité\s*Balance comptable/);
    await page.goto('/app/reporting');
    await expect(page).toHaveURL(/\/app\/comptabilite\/analyse\/balance$/);
    await page.goto('/app/comptabilite/rapports/grand-livre');
    await expect(page).toHaveURL(/\/app\/comptabilite\/analyse\/grand-livre$/);
    await page.goto('/app/comptabilite/tiers/clients');
    await expect(page).toHaveURL(/\/app\/comptabilite\/clients$/);
  });
});

test.describe('Comptabilité : un lien et cinq menus groupés', () => {
  test('Tableau de bord, then Clients, Fournisseurs, Comptabilité, Analyse, Configuration', async ({
    page,
  }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    const full = moduleNav(page).locator('.entries--full > li');
    await expect(full).toHaveText([
      'Tableau de bord',
      /Clients/,
      /Fournisseurs/,
      /Comptabilité/,
      /Analyse/,
      /Configuration/,
    ]);
    // As Odoo's Facturation (note backend 0038): the documents, the products, the partners.
    const clients = await openMenu(page, 'Clients');
    await expect(clients.getByRole('menuitemradio')).toHaveText([
      'Factures',
      'Avoirs',
      'Produits',
      'Clients',
    ]);
    await clients.getByRole('menuitemradio', { name: 'Clients', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/clients$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Clients');
    await expect(page.getByRole('table')).toBeVisible();
    const suppliers = await openMenu(page, 'Fournisseurs');
    await suppliers.getByRole('menuitemradio', { name: 'Fournisseurs', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fournisseurs');
  });

  test('Comptabilité ▾: sans doublon, lettrage operational (V2.1 A4)', async ({ page }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    const menu = await openMenu(page, 'Comptabilité');
    // Journaux et Plan comptable : Configuration ; Échéances : Analyse ; Contacts : son application.
    // As Odoo 20 (note backend 0077): Transactions, Actif & passif, Clôture.
    await expect(menu.getByRole('menuitemradio')).toHaveText([
      'Écritures',
      'Pièces comptables',
      'Immobilisations',
      'Emprunts',
      'Lettrage',
      'Clôture',
    ]);
    const lettering = menu.getByRole('menuitemradio', { name: 'Lettrage' });
    await expect(lettering).not.toHaveAttribute('aria-disabled', 'true');
    await lettering.click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/lettrage$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lettrage');
  });

  test('Analyse ▾: reports under announced titles', async ({ page }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    const menu = await openMenu(page, 'Analyse');
    for (const [title, items] of [
      ['Rapports financiers', ['Bilan', 'Compte de résultat', 'Tableau des flux de trésorerie']],
      [
        'Rapports comptables',
        ['Balance comptable', 'Grand livre', 'Livre-journal', 'Réévaluation des devises'],
      ],
      [
        'Rapports de tiers',
        ['Échéances', 'Balance clients', 'Balance fournisseurs', 'Grand livre des partenaires'],
      ],
      ['Analyses', ['Analytique', 'Journal d’audit']],
    ] as const) {
      await expect(menu.getByRole('group', { name: title }).getByRole('menuitemradio')).toHaveText([
        ...items,
      ]);
    }
    await menu.getByRole('menuitemradio', { name: 'Balance comptable' }).click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/analyse\/balance$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Balance comptable');
    // Its exports are in its bar, as Odoo's (note backend 0052).
    await expect(page.getByRole('button', { name: 'Télécharger la balance en PDF' })).toBeVisible();
  });

  test('Configuration ▾: the configuration of every domain, grouped', async ({ page }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    const menu = await openMenu(page, 'Configuration');
    const titles = menu.getByRole('group');
    await expect(titles).toHaveCount(7);
    for (const title of [
      'Général',
      'Comptabilité',
      'Produits',
      'Taxes',
      'Immobilisations',
      'Analytique',
      'Emprunts',
    ]) {
      await expect(menu.getByRole('group', { name: title, exact: true })).toBeVisible();
    }
    // Plus de « Paiements » : les délais sont sur la fiche du tiers (en jours).
    await expect(menu.getByRole('group', { name: 'Paiements', exact: true })).toHaveCount(0);
    await menu
      .getByRole('group', { name: 'Comptabilité', exact: true })
      .getByRole('menuitemradio', { name: 'Journaux' })
      .click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/journaux$/);
  });

  test('no « Trésorerie » tab, as Odoo: a bank card opens its transactions', async ({ page }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    await page.getByRole('link', { name: 'Transactions — Banque principale' }).click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/tresorerie\/transactions\?compte=/);
    await expect(page.getByRole('navigation', { name: 'Navigation Trésorerie' })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réconciliation bancaire');
  });

  const DOMAINS = [
    {
      menu: 'Comptabilité',
      label: 'Immobilisations',
      url: /\/app\/comptabilite\/immobilisations\/actifs$/,
      trail: 'Immobilisations\\s*Immobilisations',
    },
    {
      menu: 'Comptabilité',
      label: 'Emprunts',
      url: /\/app\/comptabilite\/emprunts\/liste$/,
      trail: 'Emprunts\\s*Emprunts',
    },
    {
      menu: 'Analyse',
      label: 'Journal d’audit',
      url: /\/app\/comptabilite\/audit\/journal$/,
      trail: 'Audit\\s*Journal d’audit',
    },
    {
      menu: 'Configuration',
      label: 'Plans analytiques',
      url: /\/app\/comptabilite\/analytique\/plans$/,
      trail: 'Analytique\\s*Plans analytiques',
    },
  ];
  for (const domain of DOMAINS) {
    test(`${domain.label} opens from Comptabilité › ${domain.menu}`, async ({ page }) => {
      await page.goto('/app/comptabilite/tableau-de-bord');
      await openFrom(page, domain.menu, domain.label);
      await expect(page).toHaveURL(domain.url);
      await expect(breadcrumb(page)).toHaveText(new RegExp(`Comptabilité\\s*${domain.trail}`));
    });
  }

  test('Contacts is an application; its records still open inside Comptabilité', async ({
    page,
  }) => {
    // Hors du menu Comptabilité (doublon de l'application), l'écran reste ouvert par son adresse
    // et par les liens des écritures, échéances, lettrages et opérations.
    await page.goto('/app/comptabilite/contacts');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacts');
    await page.getByRole('table').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/contacts\/[^/]+$/);
    await expect(breadcrumb(page)).toHaveText(/Comptabilité\s*Contacts/);
  });
});

test.describe('Import / export contextuels', () => {
  test('import is started from Écritures and imports entries only', async ({ page }) => {
    await page.goto('/app/comptabilite/ecritures/pieces');
    await page.getByRole('button', { name: 'Actions' }).click();
    // The API V1 has no export of entries: not offered.
    await expect(page.getByRole('menuitem')).toHaveText(['Importer des écritures']);
    await page.getByRole('menuitem', { name: 'Importer des écritures' }).click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/ecritures\/import$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import d’écritures');
    await expect(breadcrumb(page)).toHaveText(/Comptabilité\s*Écritures\s*Import d’écritures/);
    await expect(page.getByText('Crée des écritures en brouillon')).toBeVisible();
    // No generic choice of the object to import.
    await expect(page.getByText(/Quel objet|Choisir un type/)).toHaveCount(0);
  });

  test('export is started from Tiers and exports partners only', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Contacts/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les contacts');
    await page.getByRole('button', { name: 'Actions' }).click();
    await page.getByRole('menuitem', { name: 'Exporter les contacts' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Exporter les contacts ?' });
    await expect(dialog).toContainText('tous les contacts');
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('there is no Import / Export application, route nor menu entry', async ({ page }) => {
    await page.goto('/imports-exports');
    await expect(page.getByText('Cette page n’existe pas.')).toBeVisible();
    await page.goto('/app/comptabilite/tableau-de-bord');
    for (const menu of ['Comptabilité', 'Analyse', 'Configuration']) {
      await openMenu(page, menu);
      await expect(page.getByRole('menuitemradio', { name: /import|export/i })).toHaveCount(0);
      await page.keyboard.press('Escape');
    }
  });

  test('a read-only profile has no import / export action', async ({ page, api }) => {
    api.withPermissions(COMPANY_A.public_id, PROFILES.viewer);
    await page.goto('/app/comptabilite/ecritures/pieces');
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Actions' })).toHaveCount(0);
  });
});

test.describe('Domaines selon la société (permissions données par le serveur)', () => {
  test('a services company does not see fixed assets, loans nor analytics', async ({ page }) => {
    await page.goto('/app/comptabilite/tableau-de-bord');
    await page.getByRole('button', { name: /Société active/ }).click();
    await page.getByRole('menuitemradio', { name: /FILIALE SÉNÉGAL/ }).click();
    await expect(page).toHaveURL(/\/app\/comptabilite\/tableau-de-bord$/);
    await openMenu(page, 'Configuration');
    for (const hidden of ['Immobilisations', 'Emprunts', 'Analytique']) {
      await expect(page.getByRole('group', { name: hidden, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole('group', { name: 'Taxes', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    await page.goto('/app/comptabilite/emprunts');
    await expect(page).toHaveURL(/\/app\/comptabilite\/tableau-de-bord$/);
    await expect(
      page.getByText('Cet écran n’est pas disponible pour votre profil ou pour cette société.'),
    ).toBeVisible();
  });
});
