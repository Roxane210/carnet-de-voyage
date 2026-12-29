import '@testing-library/jest-dom/vitest';
import { computeTripTotals } from '@carnet-de-route/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictResolverModal } from '../src/components/ConflictResolverModal.js';
import { BookingsDocumentsTab } from '../src/components/bookings/BookingsDocumentsTab.js';
import { TripDashboardTab } from '../src/components/dashboard/TripDashboardTab.js';
import { RoadbookTab } from '../src/components/roadbook/RoadbookTab.js';
import { MockRepository } from '../src/data/mock-repository.js';
import { MOCK_TRIP_ITALY_ID } from '../src/data/mock-seed.js';

afterEach(cleanup);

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
  });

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

    fireEvent.click(screen.getByRole('button', { name: 'Étape / Note / POI' }));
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
  });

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
});
