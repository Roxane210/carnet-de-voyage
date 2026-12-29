import { expect, test } from '@playwright/test';

function createMinimalPdfBuffer(): Buffer {
  const streamContent = 'BT\n/F1 14 Tf\n54 740 Td\n(E2E BILLET PDF) Tj\nET\n';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const PNG_1X1_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test.describe.serial('Carnet de Route E2E — CUJs 1 à 5, Hors-ligne et Conflits', () => {
  test('CUJs 1-5 : roadbook, trajets, POI, PDF <canvas> hors-ligne, ajout/suppression hors-ligne et synchro', async ({
    browser,
  }) => {
    const pixelContext = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const page = await pixelContext.newPage();
    page.on('dialog', (dialog) => void dialog.accept());

    await page.goto('/');
    await expect(page.getByText('Synchronisé NAS')).toBeVisible();

    // Attendre que le Service Worker Workbox soit actif pour le mode avion
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // Créer un voyage
    await page.getByRole('button', { name: 'Nouveau voyage' }).click();
    await page.getByLabel('Nom du voyage').fill('Voyage E2E Italie');
    await page.getByLabel('Date de début').fill('2026-07-10');
    await page.getByLabel('Date de fin').fill('2026-07-15');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(page.getByRole('heading', { name: 'Voyage E2E Italie' })).toBeVisible();

    // Ajouter vol aller (08:15)
    await page.getByRole('button', { name: 'Transport / Location' }).click();
    await page.getByLabel('Titre').fill('Vol E2E AF101');
    await page.getByLabel('Référence / PNR').fill('E2EPNR');
    await page.getByLabel(/Début \/ Prise en charge/).fill('2026-07-10T08:15');
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('08:15')).toBeVisible();

    // Ajouter 2 hébergements séparés par 1 nuit intermédiaire (avec ville & coût)
    await page.getByRole('button', { name: 'Hébergement', exact: true }).click();
    await page.getByLabel('Nom de l’hébergement').fill('Hôtel Milan E2E');
    await page.getByLabel(/Ville \/ Localisation/).fill('Milan');
    await page.getByLabel("Date d'arrivée").fill('2026-07-10');
    await page.getByLabel(/Date de départ/).fill('2026-07-12');
    await page.getByLabel(/Coût réel \/ payé/).fill('320');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await page.getByRole('button', { name: 'Hébergement', exact: true }).click();
    await page.getByLabel('Nom de l’hébergement').fill('Hôtel Venise E2E');
    await page.getByLabel(/Ville \/ Localisation/).fill('Venise');
    await page.getByLabel("Date d'arrivée").fill('2026-07-13');
    await page.getByLabel(/Date de départ/).fill('2026-07-15');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    await expect(page.getByText(/1 nuit\(s\) intermédiaire\(s\) sans hébergement/)).toBeVisible();
    await expect(page.getByText(/Séjour en cours · Nuit 2\/2/).first()).toBeVisible();

    // Renseigner le segment entre hébergements et vérifier le lien Google Maps (CUJ 1 & 5)
    await page.getByRole('button', { name: 'Saisir' }).click();
    await page.getByLabel('Distance (km)').fill('185');
    await page.getByLabel('Durée (minutes)').fill('140');
    await page.getByRole('button', { name: 'Enregistrer le trajet' }).click();
    await expect(page.getByText('185 km · 2 h 20 · Voiture')).toBeVisible();

    const mapsDirHref = await page
      .getByRole('link', { name: /Ouvrir l'itinéraire dans Google Maps/ })
      .getAttribute('href');
    expect(mapsDirHref).toContain('https://www.google.com/maps/dir/');

    // Ajouter un POI avec extraction auto de coordonnées Google Maps (CUJ 2)
    await page.getByRole('button', { name: 'Carte & POI' }).click();
    await page.getByRole('button', { name: "Ajouter un point d'intérêt" }).click();
    await page.getByLabel('Nom du lieu').fill('Duomo E2E');
    await page
      .getByLabel('Lien Google Maps (extrait automatiquement latitude & longitude)')
      .fill('https://www.google.com/maps/@45.4642,9.19,17z');
    await page.getByLabel('Jour (vide = boîte à idées)').fill('2026-07-10');
    await page.getByRole('button', { name: 'Enregistrer' }).click();

    // Attacher un vrai PDF dans Réservations & Documents
    await page.getByRole('button', { name: 'Réservations' }).click();
    const volCard = page.locator('article.card', { hasText: 'Vol E2E AF101' });
    await volCard.locator('input[type="file"]').setInputFiles({
      name: 'billet-e2e.pdf',
      mimeType: 'application/pdf',
      buffer: createMinimalPdfBuffer(),
    });
    await expect(page.getByRole('button', { name: 'billet-e2e.pdf', exact: true })).toBeVisible();

    // Retour liste voyages -> Synchro -> libérer puis re-télécharger les PDF pour le mode hors-ligne
    await page.getByRole('button', { name: 'Voyages' }).click();
    await page.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(page.getByText('Synchronisé NAS')).toBeVisible();
    await expect(page.getByText(/PDF prêts hors-ligne/)).toBeVisible();

    await page.getByRole('button', { name: "Libérer l'espace des PDF" }).click();
    await expect(page.getByText(/Mise à jour des PDF requise/)).toBeVisible();
    await page.getByRole('button', { name: 'Préparer les PDF hors-ligne' }).click();
    await expect(page.getByText(/PDF prêts hors-ligne/)).toBeVisible();

    // MODE AVION STRICT (CUJ 3 & 4)
    await pixelContext.setOffline(true);
    await page.getByRole('button', { name: 'Ouvrir le roadbook' }).first().click();

    await expect(page.getByText('08:15')).toBeVisible();
    await expect(page.getByText('185 km · 2 h 20 · Voiture')).toBeVisible();

    // Ouvrir le PDF hors-ligne et vérifier <canvas> sans <iframe>
    await page.getByRole('button', { name: 'billet-e2e.pdf', exact: true }).first().click();
    const canvas = page.locator('.pdf-canvas-wrap canvas');
    await expect(canvas).toBeVisible();
    await expect
      .poll(async () => {
        const box = await canvas.boundingBox();
        return box ? box.width : 0;
      })
      .toBeGreaterThan(50);
    expect(await page.locator('iframe').count()).toBe(0);
    await page.getByRole('button', { name: 'Fermer' }).click();

    // Ajouter une dépense hors-ligne
    await page.getByRole('button', { name: 'Budget (€)' }).click();
    await page.getByLabel('Libellé').fill('Carburant hors-ligne');
    await page.getByLabel('Montant réel (€)').fill('42.50');
    await page.getByRole('button', { name: 'Ajouter la dépense' }).click();
    await expect(page.getByText('Carburant hors-ligne')).toBeVisible();

    // Ajouter une image PNG hors-ligne et supprimer le PDF hors-ligne
    await page.getByRole('button', { name: 'Réservations' }).click();
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: 'recu-offline.png',
        mimeType: 'image/png',
        buffer: PNG_1X1_BUFFER,
      });
    await expect(page.getByRole('button', { name: 'recu-offline.png', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Supprimer billet-e2e.pdf', exact: true }).click();
    await expect(page.getByRole('button', { name: 'billet-e2e.pdf', exact: true })).toHaveCount(0);

    // Reconnexion et synchronisation vers le NAS
    await pixelContext.setOffline(false);
    await page.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(page.getByText('Synchronisé NAS')).toBeVisible();

    // Vérifier depuis un navigateur Desktop vierge que tout est synchronisé sur le NAS
    const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const desktopPage = await desktopContext.newPage();
    await desktopPage.goto('/');
    await desktopPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await desktopPage.getByRole('button', { name: 'Ouvrir le roadbook' }).first().click();

    await desktopPage.getByRole('button', { name: 'Budget (€)' }).click();
    await expect(desktopPage.getByText('Carburant hors-ligne')).toBeVisible();

    await desktopPage.getByRole('button', { name: 'Réservations' }).click();
    await expect(desktopPage.getByRole('button', { name: 'recu-offline.png', exact: true })).toBeVisible();
    await expect(desktopPage.getByRole('button', { name: 'billet-e2e.pdf', exact: true })).toHaveCount(0);

    await desktopContext.close();
    await pixelContext.close();
  });

  test('Conflits multi-appareils : modification concurrente + suppression vs modification et arbitrage', async ({
    browser,
  }) => {
    const pixelContext = await browser.newContext({ viewport: { width: 412, height: 915 } });
    const tabletContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });

    const pixelPage = await pixelContext.newPage();
    const tabletPage = await tabletContext.newPage();
    pixelPage.on('dialog', (d) => void d.accept());
    tabletPage.on('dialog', (d) => void d.accept());

    // Initialiser et nommer les 2 appareils
    await pixelPage.goto('/');
    await pixelPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(pixelPage.getByText('Voyage E2E Italie')).toBeVisible();

    await tabletPage.goto('/');
    await tabletPage.getByTitle('Modifier le nom de cet appareil').click();
    await tabletPage.getByLabel("Nom de l'appareil").fill('Tablette');
    await tabletPage.getByRole('button', { name: 'OK', exact: true }).click();
    await tabletPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(tabletPage.getByText('Voyage E2E Italie')).toBeVisible();

    // Pixel 8 ouvre le voyage et passe hors-ligne
    await pixelPage.getByRole('button', { name: 'Ouvrir le roadbook' }).first().click();
    await pixelContext.setOffline(true);

    // Tablette modifie Hôtel Milan E2E et supprime Duomo E2E puis synchronise
    await tabletPage.getByRole('button', { name: 'Ouvrir le roadbook' }).first().click();
    const tabletMilanCard = tabletPage.locator('article.entry-card', {
      hasText: 'Hôtel Milan E2E',
    }).first();
    await tabletMilanCard.getByRole('button').first().click();
    await tabletPage.getByLabel('Nom de l’hébergement').fill('Hôtel Milan (Tablette)');
    await tabletPage.getByRole('button', { name: 'Enregistrer' }).click();

    const tabletDuomoCard = tabletPage.locator('article.entry-card', { hasText: 'Duomo E2E' });
    await tabletDuomoCard.getByRole('button').first().click();
    await tabletPage.getByRole('button', { name: 'Supprimer' }).click();

    await tabletPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(tabletPage.getByText('Synchronisé NAS')).toBeVisible();

    // Pixel 8 (hors-ligne) modifie le même Hôtel Milan E2E et le même Duomo E2E
    const pixelMilanCard = pixelPage.locator('article.entry-card', {
      hasText: 'Hôtel Milan E2E',
    }).first();
    await pixelMilanCard.getByRole('button').first().click();
    await pixelPage.getByLabel('Nom de l’hébergement').fill('Hôtel Milan (Pixel 8)');
    await pixelPage.getByRole('button', { name: 'Enregistrer' }).click();

    const pixelDuomoCard = pixelPage.locator('article.entry-card', { hasText: 'Duomo E2E' });
    await pixelDuomoCard.getByRole('button').first().click();
    await pixelPage.getByLabel('Titre').fill('Duomo (Pixel 8)');
    await pixelPage.getByRole('button', { name: 'Enregistrer' }).click();

    // Pixel 8 revient en ligne -> 3 conflits remontés (hébergement + ligne budget liée + POI supprimé)
    await pixelContext.setOffline(false);
    await pixelPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(pixelPage.getByRole('button', { name: /Arbitrer \((2|3)\)/ })).toBeVisible();

    // Arbitrage des conflits côté Pixel 8
    await pixelPage.getByRole('button', { name: /Arbitrer \((2|3)\)/ }).click();
    const keepLocalBtn = pixelPage.getByRole('button', { name: 'Garder ma version', exact: true });
    let remainingKeep = await keepLocalBtn.count();
    while (remainingKeep > 0) {
      await keepLocalBtn.first().click();
      await expect(keepLocalBtn).toHaveCount(remainingKeep - 1);
      remainingKeep -= 1;
    }
    await pixelPage
      .getByRole('button', { name: 'Restaurer et garder ma version', exact: true })
      .click();
    await expect(pixelPage.getByText('Synchronisé NAS')).toBeVisible();

    // Vérifier la cohérence finale sur la Tablette après synchro
    await tabletPage.getByRole('button', { name: 'Synchro', exact: true }).click();
    await expect(tabletPage.getByText('Synchronisé NAS')).toBeVisible();
    await expect(tabletPage.getByText('Hôtel Milan (Pixel 8)').first()).toBeVisible();
    await expect(tabletPage.getByText('Duomo (Pixel 8)')).toBeVisible();

    await pixelContext.close();
    await tabletContext.close();
  });
});
