import '@testing-library/jest-dom/vitest';
import { computeTripTotals } from '@carnet-de-route/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as pdfjsLib from 'pdfjs-dist';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: vi.fn(),
}));
import { ConflictResolverModal } from '../src/components/ConflictResolverModal.js';
import { AttachmentViewerModal } from '../src/components/bookings/AttachmentViewerModal.js';
import { BookingsDocumentsTab } from '../src/components/bookings/BookingsDocumentsTab.js';
import { TripDashboardTab } from '../src/components/dashboard/TripDashboardTab.js';
import { ItemFormDrawer } from '../src/components/roadbook/ItemFormDrawer.js';
import { RoadbookTab } from '../src/components/roadbook/RoadbookTab.js';
import { MockRepository } from '../src/data/mock-repository.js';
import { MOCK_TRIP_ITALY_ID } from '../src/data/mock-seed.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('RoadbookTab UI', () => {
  it('affiche les heures locales murales sans décalage UTC et les segments entre hébergements', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    expect(bundle).not.toBeNull();

    render(<RoadbookTab repository={repo} bundle={bundle!} />);

    // Heure locale murale exacte du vol aller (08:15) et retour (17:40)
    expect(screen.getByText('08:15')).toBeInTheDocument();
    expect(screen.getByText('17:40')).toBeInTheDocument();

    // Segment rempli Milan -> Côme
    expect(screen.getByText(/76\.4 km/)).toBeInTheDocument();

    // Segment manquant Côme -> Venise avec alerte de nuitée intermédiaire
    expect(screen.getByText(/1 nuit\(s\) intermédiaire\(s\) sans hébergement/)).toBeInTheDocument();
    expect(screen.getByText('Distance et durée à renseigner')).toBeInTheDocument();
  });

  it('permet de renseigner la distance et la durée d’un trajet manquant entre hébergements', async () => {
    const repo = new MockRepository();
    const initialBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);

    render(<RoadbookTab repository={repo} bundle={initialBundle!} />);

    const saisirButton = screen.getByRole('button', { name: 'Saisir' });
    fireEvent.click(saisirButton);

    const kmInput = screen.getByPlaceholderText('Ex. 195');
    const minInput = screen.getByPlaceholderText('Ex. 135');
    fireEvent.change(kmInput, { target: { value: '295' } });
    fireEvent.change(minInput, { target: { value: '190' } });

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le trajet' }));

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(updated?.accommodationLegs).toHaveLength(2);
      const savedLeg = updated?.accommodationLegs.find((l) => l.distance_km === 295);
      expect(savedLeg?.duration_minutes).toBe(190);
    });
  });

  it('affiche la ville par jour, les séjours/locations multi-jours et permet d’ajouter un hébergement avec coût depuis + Étape', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);

    render(<RoadbookTab repository={repo} bundle={bundle!} />);

    // Ville de l'hébergement (Milan) et séjours/locations multi-jours visibles
    expect(screen.getAllByText(/Milan/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Séjour en cours · Nuit 2\/2/)).toBeInTheDocument();
    expect(screen.getByText(/En cours · Jour 2\/5/)).toBeInTheDocument();

    // Cliquer sur "+ Étape" du 1er jour puis choisir "Hébergement" et saisir un coût
    const addStepButtons = screen.getAllByRole('button', { name: /Étape$/ });
    fireEvent.click(addStepButtons[0]!);

    fireEvent.click(screen.getByRole('tab', { name: /Hébergement/ }));
    fireEvent.change(screen.getByLabelText(/Nom de l’hébergement/), {
      target: { value: 'Airbnb Vérone Test' },
    });
    fireEvent.change(screen.getByLabelText(/Ville \/ Localisation/), {
      target: { value: 'Vérone' },
    });
    fireEvent.change(screen.getByLabelText(/Coût réel \/ payé/), {
      target: { value: '240' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const acc = updated?.accommodations.find((a) => a.name === 'Airbnb Vérone Test');
      expect(acc?.city).toBe('Vérone');
      const linkedBudget = updated?.budgetItems.find((b) => b.linked_entity_id === acc?.id);
      expect(linkedBudget?.actual_eur_cents).toBe(24000);
      expect(linkedBudget?.category).toBe('accommodation');
    });
  }, 60000);

  it('permet d’annuler puis réactiver une réservation dans Réservations en préservant son coût lié', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const initialTotals = computeTripTotals(bundle!.accommodationLegs, bundle!.budgetItems, {
      accommodations: bundle!.accommodations,
      bookings: bundle!.bookings,
    });

    const { rerender } = render(
      <BookingsDocumentsTab
        repository={repo}
        bundle={bundle!}
        onOpenAttachment={() => {}}
      />,
    );

    const cancelButtons = screen.getAllByRole('button', { name: 'Annuler' });
    expect(cancelButtons.length).toBeGreaterThan(0);
    fireEvent.click(cancelButtons[0]!);

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(updated?.accommodations.some((a) => a.status === 'cancelled')).toBe(true);
      const afterCancelTotals = computeTripTotals(updated!.accommodationLegs, updated!.budgetItems, {
        accommodations: updated!.accommodations,
        bookings: updated!.bookings,
      });
      expect(afterCancelTotals.actualEurCents).toBeLessThan(initialTotals.actualEurCents);
    });

    // Réactiver -> le coût lié revient intact dans les totaux
    const cancelledBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    rerender(
      <BookingsDocumentsTab
        repository={repo}
        bundle={cancelledBundle!}
        onOpenAttachment={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Réactiver' }));

    await waitFor(async () => {
      const restored = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const restoredTotals = computeTripTotals(restored!.accommodationLegs, restored!.budgetItems, {
        accommodations: restored!.accommodations,
        bookings: restored!.bookings,
      });
      expect(restoredTotals.actualEurCents).toBe(initialTotals.actualEurCents);
    });

    confirmSpy.mockRestore();
  });

  it('rejette des coordonnées hors bornes dans le formulaire et formate day_cities dans ConflictResolverModal', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    render(<RoadbookTab repository={repo} bundle={bundle!} />);

    fireEvent.click(screen.getByRole('button', { name: 'Spectacle / Visite' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Lieu invalide' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '9.19' } });
    fireEvent.submit(screen.getByLabelText('Titre').closest('form')!);

    expect(screen.getByRole('alert')).toHaveTextContent(/entre -90 et 90/);

    cleanup();
    render(
      <ConflictResolverModal
        conflicts={[
          {
            id: 'conf-1',
            entity_type: 'trips',
            entity_id: MOCK_TRIP_ITALY_ID,
            local_record: { title: 'Italie', day_cities: { '2026-07-13': 'Vérone' } },
            server_record: { title: 'Italie', day_cities: { '2026-07-13': 'Padoue' } },
            local_deleted: false,
            server_deleted: false,
            server_device: 'Tablette',
            detected_at: new Date().toISOString(),
          },
        ]}
        onResolve={async () => {}}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('2026-07-13: Vérone')).toBeInTheDocument();
    expect(screen.getByText('2026-07-13: Padoue')).toBeInTheDocument();
  }, 60000);

  it('affiche les KPI clavier et la bande des jours dans TripDashboardTab', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const onOpenDay = vi.fn();
    const onNav = vi.fn();

    render(
      <TripDashboardTab
        bundle={bundle!}
        onOpenRoadbookDay={onOpenDay}
        onNavigateTab={onNav}
      />,
    );

    const budgetKpi = screen.getByRole('button', { name: /Budget réel \/ prévu/ });
    fireEvent.click(budgetKpi);
    expect(onNav).toHaveBeenCalledWith('budget');

    fireEvent.click(screen.getByRole('button', { name: /J1.*Milan/ }));
    expect(onOpenDay).toHaveBeenCalledWith('2026-07-10');
  });

  it('permet de créer un spectacle avec PDF et numéro de réservation dans Roadbook et joindre un PDF sur un hébergement', async () => {
    const repo = new MockRepository();
    const initialBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);

    const { rerender } = render(<RoadbookTab repository={repo} bundle={initialBundle!} />);

    // 1. Créer un spectacle avec numéro de réservation, coût et PDF joint dès la création
    fireEvent.click(screen.getByRole('button', { name: 'Spectacle / Visite' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Opéra La Scala' } });
    fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'confirmed' } });
    fireEvent.change(screen.getByLabelText('Numéro de réservation / Billet'), {
      target: { value: 'SCALA-2026' },
    });
    fireEvent.change(screen.getByLabelText('Billetterie / Organisateur'), {
      target: { value: 'Teatro alla Scala' },
    });
    fireEvent.change(screen.getByLabelText(/Coût réel \/ payé/), { target: { value: '180' } });

    const drawerDialog = screen.getByRole('dialog');
    const drawerFileInput = drawerDialog.querySelector('input[type="file"]') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4\n'], 'billet-scala.pdf', { type: 'application/pdf' });
    fireEvent.change(drawerFileInput, { target: { files: [pdfFile] } });
    expect(screen.getByText('billet-scala.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const createdShow = updated?.places.find((p) => p.title === 'Opéra La Scala');
      expect(createdShow?.category).toBe('show');
      expect(createdShow?.booking_ref).toBe('SCALA-2026');
      expect(createdShow?.provider).toBe('Teatro alla Scala');
      expect(
        updated?.attachments.some(
          (a) => a.entity_id === createdShow?.id && a.filename === 'billet-scala.pdf',
        ),
      ).toBe(true);
      expect(
        updated?.budgetItems.find((b) => b.linked_entity_id === createdShow?.id)?.actual_eur_cents,
      ).toBe(18000);
    });

    // 2. Attacher directement un PDF sur la carte Hôtel Brera Milano dans le Roadbook
    const bundleAfterShow = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    rerender(<RoadbookTab repository={repo} bundle={bundleAfterShow!} />);
    const hotelHeading = screen.getAllByText('Hôtel Brera Milano')[0]!;
    const hotelCard = hotelHeading.closest('article')!;
    expect(
      within(hotelCard).getByRole('button', { name: /Joindre PDF ou photo à Hôtel Brera Milano/ }),
    ).toBeInTheDocument();
    const cardFileInput = hotelCard.querySelector('input[type="file"]') as HTMLInputElement;

    // 2a. Un fichier vide (0 octet) doit être rejeté avec un message role="alert"
    const emptyPdf = new File([], 'vide.pdf', { type: 'application/pdf' });
    fireEvent.change(cardFileInput, { target: { files: [emptyPdf] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/vide \(0 octet\)/i);

    const hotelPdf = new File(['%PDF-1.4\n'], 'voucher-hotel.pdf', { type: 'application/pdf' });
    fireEvent.change(cardFileInput, { target: { files: [hotelPdf] } });

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(updated?.attachments.some((a) => a.filename === 'voucher-hotel.pdf')).toBe(true);
    });

    // 3. Déplacer un spectacle confirmé vers un autre jour doit conserver le statut « confirmed »
    const bundleWithShow = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    rerender(<RoadbookTab repository={repo} bundle={bundleWithShow!} />);
    const moveSelect = screen.getByLabelText('Déplacer Opéra La Scala vers un autre jour');
    fireEvent.change(moveSelect, { target: { value: '2026-07-11' } });
    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const moved = updated?.places.find((p) => p.title === 'Opéra La Scala');
      expect(moved?.day_date).toBe('2026-07-11');
      expect(moved?.status).toBe('confirmed');
    });

    // 4. Supprimer le spectacle depuis le tiroir doit aussi nettoyer ses pièces jointes
    const confirmDeleteSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Opéra La Scala' }));
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(updated?.places.some((p) => p.title === 'Opéra La Scala')).toBe(false);
      expect(updated?.attachments.some((a) => a.filename === 'billet-scala.pdf')).toBe(false);
    });
    confirmDeleteSpy.mockRestore();
  }, 60000);

  it('ferme uniquement AttachmentViewerModal avec Échap sans fermer ItemFormDrawer sous-jacent', async () => {
    const repo = new MockRepository();
    vi.spyOn(repo, 'getAttachmentBlob').mockResolvedValue(null);
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const place = bundle!.places[0]!;
    const att = {
      id: 'att-esc-test',
      trip_id: MOCK_TRIP_ITALY_ID,
      entity_type: 'places_activities' as const,
      entity_id: place.id,
      filename: 'billet.pdf',
      mime_type: 'application/pdf' as const,
      size_bytes: 1200,
      storage_path: 'attachments/billet.pdf',
      sha256: 'deadbeef',
      server_seq: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      sync_status: 'synced' as const,
    };

    const onCloseDrawer = vi.fn();
    const onCloseViewer = vi.fn();
    render(
      <>
        <ItemFormDrawer
          repository={repo}
          tripId={MOCK_TRIP_ITALY_ID}
          target={{ kind: 'place', item: place, defaultDate: place.day_date }}
          attachments={[att]}
          onClose={onCloseDrawer}
        />
        <AttachmentViewerModal repository={repo} attachment={att} onClose={onCloseViewer} />
      </>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseViewer).toHaveBeenCalledTimes(1);
    expect(onCloseDrawer).not.toHaveBeenCalled();
  });

  it('permet de filtrer Spectacles / Visites dans Réservations, modifier un spectacle et l’annuler en excluant son coût', async () => {
    const repo = new MockRepository();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const createdShow = await repo.savePlaceActivity({
      trip_id: MOCK_TRIP_ITALY_ID,
      day_date: '2026-07-10',
      start_local_time: '20:00',
      title: 'Opéra La Scala',
      category: 'show',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'confirmed',
      booking_ref: 'SCALA-2026',
      provider: 'Teatro alla Scala',
      notes: null,
    });
    await repo.saveBudgetItem({
      trip_id: MOCK_TRIP_ITALY_ID,
      category: 'activity',
      label: 'Opéra La Scala',
      planned_eur_cents: 18000,
      actual_eur_cents: 18000,
      expense_date: '2026-07-10',
      linked_entity_type: 'places_activities',
      linked_entity_id: createdShow.id,
      notes: null,
    });

    const bundleForBookings = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const bookingsView = render(
      <BookingsDocumentsTab
        repository={repo}
        bundle={bundleForBookings!}
        onOpenAttachment={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Spectacles / Visites' }));
    expect(screen.getByText('Opéra La Scala')).toBeInTheDocument();
    expect(screen.queryByText('Hôtel Brera Milano')).not.toBeInTheDocument();

    const scalaCard = screen.getByText('Opéra La Scala').closest('article')!;
    fireEvent.click(within(scalaCard).getByRole('button', { name: 'Modifier' }));
    fireEvent.change(screen.getByLabelText('Numéro de réservation / Billet'), {
      target: { value: 'SCALA-2026-V2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(updated?.places.find((p) => p.id === createdShow.id)?.booking_ref).toBe(
        'SCALA-2026-V2',
      );
    });

    const bundleAfterEdit = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    bookingsView.rerender(
      <BookingsDocumentsTab
        repository={repo}
        bundle={bundleAfterEdit!}
        onOpenAttachment={() => {}}
      />,
    );
    const scalaCardAfter = screen.getByText('Opéra La Scala').closest('article')!;
    fireEvent.click(within(scalaCardAfter).getByRole('button', { name: 'Annuler' }));

    await waitFor(async () => {
      const updated = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const cancelledShow = updated?.places.find((p) => p.id === createdShow.id);
      expect(cancelledShow?.status).toBe('cancelled');
      const totals = computeTripTotals(updated!.accommodationLegs, updated!.budgetItems, {
        accommodations: updated!.accommodations,
        bookings: updated!.bookings,
        places: updated!.places,
      });
      const withShow = computeTripTotals(
        bundleAfterEdit!.accommodationLegs,
        bundleAfterEdit!.budgetItems,
        {
          accommodations: bundleAfterEdit!.accommodations,
          bookings: bundleAfterEdit!.bookings,
          places: bundleAfterEdit!.places,
        },
      );
      expect(totals.actualEurCents).toBe(withShow.actualEurCents - 18000);
    });

    confirmSpy.mockRestore();
  }, 60000);

  it('permet de saisir, valider, modifier et retirer le coût depuis chaque fiche (Réservations et Roadbook) avec mise à jour du budget total', async () => {
    const repo = new MockRepository();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const acc = await repo.saveAccommodation({
      trip_id: MOCK_TRIP_ITALY_ID,
      name: 'Hôtel Test Coût',
      city: 'Rome',
      accommodation_type: 'hotel',
      status: 'confirmed',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      check_in_date: '2026-07-14',
      check_in_time: '15:00',
      check_out_date: '2026-07-15',
      check_out_time: '11:00',
      booking_ref: 'ROM-1',
      provider: 'Booking',
      phone: null,
      notes: null,
      sort_order: 10,
    });
    const bk = await repo.saveBooking({
      trip_id: MOCK_TRIP_ITALY_ID,
      type: 'flight',
      status: 'confirmed',
      title: 'Vol Test Coût',
      provider: 'Air France',
      booking_ref: 'AF-99',
      start_local_datetime: '2026-07-14T09:00',
      start_timezone: 'Europe/Paris',
      end_local_datetime: null,
      end_timezone: null,
      departure_location: 'CDG',
      arrival_location: 'FCO',
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      notes: null,
    });
    const pl = await repo.savePlaceActivity({
      trip_id: MOCK_TRIP_ITALY_ID,
      day_date: '2026-07-14',
      start_local_time: '20:30',
      title: 'Spectacle Test Coût',
      category: 'show',
      description: null,
      address: null,
      lat: null,
      lng: null,
      maps_url: null,
      status: 'confirmed',
      booking_ref: 'SHOW-9',
      provider: 'Opéra',
      notes: null,
    });

    const initialBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const baseTotals = computeTripTotals(
      initialBundle!.accommodationLegs,
      initialBundle!.budgetItems,
      {
        accommodations: initialBundle!.accommodations,
        bookings: initialBundle!.bookings,
        places: initialBundle!.places,
      },
    );

    const view = render(
      <BookingsDocumentsTab
        repository={repo}
        bundle={initialBundle!}
        onOpenAttachment={() => {}}
      />,
    );

    // 1. Validation erreur sur montant négatif + fermeture par Échap sans quitter l'onglet
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un coût pour Hôtel Test Coût' }));
    const costDialog = screen.getByRole('dialog', { name: 'Coût de Hôtel Test Coût' });
    fireEvent.change(within(costDialog).getByLabelText(/Coût réel \/ payé/), {
      target: { value: '-20' },
    });
    fireEvent.click(within(costDialog).getByRole('button', { name: 'Enregistrer le coût' }));
    expect(within(costDialog).getByRole('alert')).toHaveTextContent(/positif ou nul/i);
    expect(screen.getByRole('dialog', { name: 'Coût de Hôtel Test Coût' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Coût de Hôtel Test Coût' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tout voir' })).toBeInTheDocument();

    // 2. Ajouter un coût sur l'hébergement (250 € réel / 280 € prévu), le vol (140 €) et le spectacle (65 €)
    const entries: Array<{ id: string; title: string; actual: string; planned: string }> = [
      { id: acc.id, title: 'Hôtel Test Coût', actual: '250', planned: '280' },
      { id: bk.id, title: 'Vol Test Coût', actual: '140', planned: '' },
      { id: pl.id, title: 'Spectacle Test Coût', actual: '65', planned: '' },
    ];

    for (const entry of entries) {
      fireEvent.click(
        screen.getByRole('button', { name: `Ajouter un coût pour ${entry.title}` }),
      );
      const dlg = screen.getByRole('dialog', { name: `Coût de ${entry.title}` });
      fireEvent.change(within(dlg).getByLabelText(/Coût réel \/ payé/), {
        target: { value: entry.actual },
      });
      if (entry.planned) {
        fireEvent.change(within(dlg).getByLabelText(/Coût prévu/), {
          target: { value: entry.planned },
        });
      }
      fireEvent.click(within(dlg).getByRole('button', { name: 'Enregistrer le coût' }));
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: `Coût de ${entry.title}` }),
        ).not.toBeInTheDocument();
      });
    }

    const updatedBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const updatedTotals = computeTripTotals(
      updatedBundle!.accommodationLegs,
      updatedBundle!.budgetItems,
      {
        accommodations: updatedBundle!.accommodations,
        bookings: updatedBundle!.bookings,
        places: updatedBundle!.places,
      },
    );
    expect(updatedTotals.actualEurCents).toBe(baseTotals.actualEurCents + 25000 + 14000 + 6500);
    expect(updatedTotals.plannedEurCents).toBe(baseTotals.plannedEurCents + 28000 + 14000 + 6500);
    expect(updatedTotals.byCategory.accommodation.actualEurCents).toBe(
      baseTotals.byCategory.accommodation.actualEurCents + 25000,
    );
    expect(updatedTotals.byCategory.transport.actualEurCents).toBe(
      baseTotals.byCategory.transport.actualEurCents + 14000,
    );
    expect(updatedTotals.byCategory.activity.actualEurCents).toBe(
      baseTotals.byCategory.activity.actualEurCents + 6500,
    );

    // 3. Retirer le coût du spectacle depuis la fenêtre de coût
    view.rerender(
      <BookingsDocumentsTab
        repository={repo}
        bundle={updatedBundle!}
        onOpenAttachment={() => {}}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Modifier le coût de Spectacle Test Coût/ }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le coût' }));

    await waitFor(async () => {
      const afterRemove = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      expect(afterRemove?.budgetItems.some((b) => b.linked_entity_id === pl.id)).toBe(false);
      const afterTotals = computeTripTotals(
        afterRemove!.accommodationLegs,
        afterRemove!.budgetItems,
        {
          accommodations: afterRemove!.accommodations,
          bookings: afterRemove!.bookings,
          places: afterRemove!.places,
        },
      );
      expect(afterTotals.actualEurCents).toBe(baseTotals.actualEurCents + 25000 + 14000);
    });

    // 4. Vérifier que le bouton Coût fonctionne aussi directement depuis une carte du RoadbookTab
    //    + préservation d'une catégorie personnalisée lors d'une modification via ItemFormDrawer
    //    + encart role="status" sur une réservation annulée dans ReservationCostModal
    view.unmount();
    const roadbookBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const roadbookView = render(<RoadbookTab repository={repo} bundle={roadbookBundle!} />);
    const costButtons = screen.getAllByRole('button', {
      name: /Modifier le coût de Hôtel Test Coût/,
    });
    fireEvent.click(costButtons[0]!);
    const hotelCostDlg = screen.getByRole('dialog', { name: 'Coût de Hôtel Test Coût' });
    fireEvent.change(within(hotelCostDlg).getByLabelText('Catégorie du budget'), {
      target: { value: 'other' },
    });
    fireEvent.click(within(hotelCostDlg).getByRole('button', { name: 'Enregistrer le coût' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Coût de Hôtel Test Coût' }),
      ).not.toBeInTheDocument();
    });

    const refreshedRoadbookBundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    roadbookView.rerender(<RoadbookTab repository={repo} bundle={refreshedRoadbookBundle!} />);

    const editHotelBtns = screen.getAllByRole('button', { name: 'Modifier Hôtel Test Coût' });
    fireEvent.click(editHotelBtns[0]!);
    fireEvent.change(screen.getByLabelText('Nom de l’hébergement'), {
      target: { value: 'Hôtel Test Coût Modifié' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(async () => {
      const afterDrawerEdit = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
      const linked = afterDrawerEdit?.budgetItems.find((b) => b.linked_entity_id === acc.id);
      expect(linked?.category).toBe('other');
      expect(linked?.label).toBe('Hôtel Test Coût Modifié');
    });

    // Encart role="status" sur réservation annulée dans ReservationCostModal
    cleanup();
    await repo.saveBooking({ ...bk, status: 'cancelled' });
    const withCancelledBk = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    render(
      <BookingsDocumentsTab
        repository={repo}
        bundle={withCancelledBk!}
        onOpenAttachment={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Modifier le coût de Vol Test Coût/ }));
    expect(screen.getByRole('status')).toHaveTextContent(/annulée.*exclu du budget total/i);

    confirmSpy.mockRestore();
  }, 60000);

  it('numérote les pastilles du Roadbook en séquence continue unique en vue Tout le voyage', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);

    const { container } = render(<RoadbookTab repository={repo} bundle={bundle!} />);
    const pinValues = Array.from(container.querySelectorAll('.timeline-pin')).map((el) =>
      Number(el.textContent?.trim()),
    );
    expect(pinValues.length).toBeGreaterThan(5);
    expect(pinValues).toEqual(pinValues.map((_, idx) => idx + 1));
    expect(new Set(pinValues).size).toBe(pinValues.length);
  });

  it('charge le PDF une seule fois au zoom, annule renderTask et appelle loadingTask.destroy() au démontage', async () => {
    const repo = new MockRepository();
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
    Object.defineProperty(pdfBlob, 'arrayBuffer', {
      value: async () => pdfBytes.buffer.slice(0),
    });
    vi.spyOn(repo, 'getAttachmentBlob').mockResolvedValue(pdfBlob);
    if (typeof URL.createObjectURL !== 'function') {
      Object.defineProperty(URL, 'createObjectURL', {
        value: vi.fn(() => 'blob:mock-pdf'),
        configurable: true,
      });
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      Object.defineProperty(URL, 'revokeObjectURL', {
        value: vi.fn(),
        configurable: true,
      });
    }

    const cancelSpy = vi.fn();
    const destroySpy = vi.fn().mockResolvedValue(undefined);
    const renderSpy = vi.fn().mockImplementation(() => ({
      promise: Promise.resolve(),
      cancel: cancelSpy,
    }));
    const mockPage = {
      getViewport: ({ scale }: { scale: number }) => ({
        width: Math.round(595 * scale),
        height: Math.round(842 * scale),
      }),
      render: renderSpy,
    };
    const mockDoc = {
      numPages: 2,
      getPage: vi.fn().mockResolvedValue(mockPage),
    };
    const getDocumentMock = vi.mocked(pdfjsLib.getDocument);
    getDocumentMock.mockReset();
    getDocumentMock.mockReturnValue({
      promise: Promise.resolve(mockDoc),
      destroy: destroySpy,
    } as unknown as pdfjsLib.PDFDocumentLoadingTask);

    const attachment = {
      id: 'att-pdf-v6-test',
      trip_id: MOCK_TRIP_ITALY_ID,
      entity_type: 'bookings' as const,
      entity_id: '33333333-3333-4333-8333-333333333301',
      filename: 'billet-v6.pdf',
      mime_type: 'application/pdf' as const,
      size_bytes: pdfBlob.size,
      storage_path: '/data/files/att-pdf-v6-test.pdf',
      sha256: 'a'.repeat(64),
      server_seq: 1,
      created_at: new Date().toISOString(),
      deleted_at: null,
    };

    const view = render(
      <AttachmentViewerModal repository={repo} attachment={attachment} onClose={() => {}} />,
    );

    await waitFor(() => {
      expect(getDocumentMock).toHaveBeenCalledTimes(1);
      expect(renderSpy).toHaveBeenCalledTimes(1);
    });

    // Zoom avant -> ne doit PAS re-parser le document PDF, et annule le renderTask précédent
    fireEvent.click(screen.getByRole('button', { name: 'Zoom avant' }));
    await waitFor(() => {
      expect(renderSpy).toHaveBeenCalledTimes(2);
    });
    expect(getDocumentMock).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // Démontage -> appelle loadingTask.destroy()
    view.unmount();
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });
});
