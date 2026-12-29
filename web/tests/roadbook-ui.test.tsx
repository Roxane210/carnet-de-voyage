import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BookingsDocumentsTab } from '../src/components/bookings/BookingsDocumentsTab.js';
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

  it('permet de modifier et annuler une réservation dans l’onglet Réservations', async () => {
    const repo = new MockRepository();
    const bundle = await repo.getTripBundle(MOCK_TRIP_ITALY_ID);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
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
    });

    confirmSpy.mockRestore();
  });
});
