import {
  BUDGET_CATEGORIES,
  computeTripTotals,
  type BudgetCategory,
} from '@carnet-de-route/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { DataRepository, TripBundle } from '../../data/repository.js';

interface BudgetTabProps {
  repository: DataRepository;
  bundle: TripBundle;
}

const CATEGORY_LABELS: Record<BudgetCategory, string> = {
  accommodation: 'Hébergement',
  transport: 'Transports (vols/trains)',
  rental: 'Locations',
  food: 'Repas & courses',
  activity: 'Activités & visites',
  other: 'Divers',
};

function formatEur(cents: number): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

function parseEurToCents(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
}

export function BudgetTab({ repository, bundle }: BudgetTabProps) {
  const [category, setCategory] = useState<BudgetCategory>('food');
  const [label, setLabel] = useState('');
  const [actualEur, setActualEur] = useState('');
  const [plannedEur, setPlannedEur] = useState('');

  const totals = computeTripTotals(bundle.accommodationLegs, bundle.budgetItems, {
    accommodations: bundle.accommodations,
    bookings: bundle.bookings,
    places: bundle.places,
  });

  const cancelledEntityIds = new Set<string>([
    ...bundle.accommodations.filter((a) => a.status === 'cancelled').map((a) => a.id),
    ...bundle.bookings.filter((b) => b.status === 'cancelled').map((b) => b.id),
    ...bundle.places.filter((p) => p.status === 'cancelled').map((p) => p.id),
  ]);

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    await repository.saveBudgetItem({
      trip_id: bundle.trip.id,
      category,
      label: label.trim(),
      planned_eur_cents: parseEurToCents(plannedEur),
      actual_eur_cents: parseEurToCents(actualEur),
      expense_date: new Date().toISOString().slice(0, 10),
      linked_entity_type: null,
      linked_entity_id: null,
      notes: null,
    });
    setLabel('');
    setActualEur('');
    setPlannedEur('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="card">
        <div className="grid-2">
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>Total prévu</div>
            <strong style={{ fontSize: '1.35rem' }}>{formatEur(totals.plannedEurCents)}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.85rem', color: 'var(--muted)' }}>Total réel</div>
            <strong style={{ fontSize: '1.35rem', color: 'var(--primary)' }}>
              {formatEur(totals.actualEurCents)}
            </strong>{' '}
            <span
              className={`badge ${totals.deltaEurCents > 0 ? 'badge--warn' : 'badge--ok'}`}
              style={{ marginLeft: 6 }}
            >
              Écart : {totals.deltaEurCents > 0 ? '+' : ''}
              {formatEur(totals.deltaEurCents)}
            </span>
          </div>
        </div>
      </section>

      <form className="card" onSubmit={(e) => void handleQuickAdd(e)}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>Ajout rapide de dépense (€)</h3>
        <div className="grid-2">
          <div className="field">
            <label className="field__label" htmlFor="bgt-cat">
              Catégorie
            </label>
            <select
              id="bgt-cat"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as BudgetCategory)}
            >
              {BUDGET_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="bgt-label">
              Libellé
            </label>
            <input
              id="bgt-label"
              className="input"
              required
              placeholder="Ex. Carburant / Dîner"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="bgt-actual">
              Montant réel (€)
            </label>
            <input
              id="bgt-actual"
              type="number"
              step="0.01"
              min="0"
              className="input"
              placeholder="0.00"
              value={actualEur}
              onChange={(e) => setActualEur(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="bgt-planned">
              Montant prévu (€, optionnel)
            </label>
            <input
              id="bgt-planned"
              type="number"
              step="0.01"
              min="0"
              className="input"
              placeholder="0.00"
              value={plannedEur}
              onChange={(e) => setPlannedEur(e.target.value)}
            />
          </div>
        </div>
        <button type="submit" className="btn btn--primary btn--sm">
          <Plus size={15} />
          Ajouter la dépense
        </button>
      </form>

      <section className="card" style={{ overflowX: 'auto' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>Synthèse par catégorie</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <th style={{ padding: '6px 4px' }}>Poste</th>
              <th style={{ padding: '6px 4px' }}>Prévu</th>
              <th style={{ padding: '6px 4px' }}>Réel</th>
              <th style={{ padding: '6px 4px' }}>Écart</th>
            </tr>
          </thead>
          <tbody>
            {BUDGET_CATEGORIES.map((cat) => {
              const row = totals.byCategory[cat];
              return (
                <tr key={cat} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 4px', fontWeight: 600 }}>{CATEGORY_LABELS[cat]}</td>
                  <td style={{ padding: '8px 4px' }}>{formatEur(row.plannedEurCents)}</td>
                  <td style={{ padding: '8px 4px' }}>{formatEur(row.actualEurCents)}</td>
                  <td style={{ padding: '8px 4px' }}>
                    {row.deltaEurCents > 0 ? '+' : ''}
                    {formatEur(row.deltaEurCents)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h3 style={{ margin: '0 0 10px', fontSize: '1rem' }}>
          Détail des lignes ({bundle.budgetItems.length})
        </h3>
        <div className="timeline-list">
          {bundle.budgetItems.map((item) => {
            const isExcluded = Boolean(
              item.linked_entity_id && cancelledEntityIds.has(item.linked_entity_id),
            );
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  paddingBottom: 8,
                  borderBottom: '1px solid var(--border)',
                  opacity: isExcluded ? 0.6 : 1,
                }}
              >
                <div>
                  <span className="badge">{CATEGORY_LABELS[item.category]}</span>{' '}
                  {isExcluded && <span className="badge badge--danger">Annulé (exclu)</span>}{' '}
                  <strong style={{ textDecoration: isExcluded ? 'line-through' : undefined }}>
                    {item.label}
                  </strong>
                  <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                    Prévu : {formatEur(item.planned_eur_cents)} · Réel :{' '}
                    {formatEur(item.actual_eur_cents)}
                    {item.expense_date ? ` · ${item.expense_date}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--sm btn--danger"
                  aria-label={`Supprimer ${item.label}`}
                  onClick={() => void repository.deleteBudgetItem(item.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
