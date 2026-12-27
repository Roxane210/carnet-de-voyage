import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
});
