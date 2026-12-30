import {
  BUDGET_CATEGORIES,
  type BudgetCategory,
  type BudgetItem,
} from '@carnet-de-route/shared';
import { Euro, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { DataRepository } from '../../data/repository.js';
import { BUDGET_CATEGORY_LABELS, centsToInputValue } from '../../utils/format.js';
import {
  describeCostTarget,
  parseOptionalEurInput,
  saveLinkedBudgetCost,
  type CostEntityTarget,
} from '../../utils/linked-budget.js';

interface ReservationCostModalProps {
  repository: DataRepository;
  tripId: string;
  target: CostEntityTarget;
  linkedBudgets: BudgetItem[];
  onClose: () => void;
}

export function ReservationCostModal({
  repository,
  tripId,
  target,
  linkedBudgets,
  onClose,
}: ReservationCostModalProps) {
  const info = describeCostTarget(target);
  const primaryBudget = linkedBudgets[0] ?? null;

  const [actualEur, setActualEur] = useState(() =>
    centsToInputValue(primaryBudget?.actual_eur_cents),
  );
  const [plannedEur, setPlannedEur] = useState(() =>
    centsToInputValue(primaryBudget?.planned_eur_cents),
  );
  const [category, setCategory] = useState<BudgetCategory>(
    () => primaryBudget?.category ?? info.defaultCategory,
  );
  const [notes, setNotes] = useState(() => primaryBudget?.notes ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [onClose, submitting]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const parsedActual = parseOptionalEurInput(actualEur);
    if (!parsedActual.valid) {
      setFormError(parsedActual.error);
      return;
    }
    const parsedPlanned = parseOptionalEurInput(plannedEur);
    if (!parsedPlanned.valid) {
      setFormError(parsedPlanned.error);
      return;
    }

    setSubmitting(true);
    try {
      await saveLinkedBudgetCost(repository, {
        tripId,
        entityType: target.entityType,
        entityId: info.entityId,
        existingBudgetIds: linkedBudgets.map((b) => b.id),
        category,
        label: info.title,
        plannedEurCents: parsedPlanned.cents,
        actualEurCents: parsedActual.cents,
        expenseDate: info.expenseDate,
        notes: notes.trim() || null,
      });
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? `Impossible d'enregistrer le coût : ${err.message}`
          : "Erreur inattendue lors de l'enregistrement du coût.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveCost = async () => {
    if (submitting || linkedBudgets.length === 0) return;
    if (!window.confirm(`Retirer le coût lié à « ${info.title} » du budget ?`)) {
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      for (const item of linkedBudgets) {
        await repository.deleteBudgetItem(item.id);
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error && err.message
          ? `Impossible de retirer le coût : ${err.message}`
          : 'Erreur inattendue lors de la suppression du coût.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Coût de ${info.title}`}
    >
      <div className="modal-panel" style={{ maxWidth: 520 }}>
        <div className="modal-panel__head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
            <Euro size={17} />
            <strong>Coût — {info.title}</strong>
            <span className="badge badge--primary">{info.typeLabel}</span>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose} disabled={submitting}>
            <X size={16} />
            Fermer
          </button>
        </div>

        {info.isCancelled && (
          <div
            role="status"
            className="card"
            style={{
              marginBottom: 12,
              borderColor: 'var(--warning)',
              background: 'var(--warning-soft)',
              fontSize: '0.88rem',
            }}
          >
            Cette réservation est annulée : son coût est conservé mais exclu du budget total tant
            qu&apos;elle n&apos;est pas réactivée.
          </div>
        )}

        <form noValidate onSubmit={(e) => void handleSubmit(e)}>
          {formError && (
            <div
              role="alert"
              className="card"
              style={{
                marginBottom: 12,
                borderColor: 'var(--danger)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontWeight: 600,
              }}
            >
              {formError}
            </div>
          )}

          <div className="grid-2">
            <div className="field">
              <label className="field__label" htmlFor="cost-modal-actual">
                Coût réel / payé (€)
              </label>
              <input
                id="cost-modal-actual"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                autoFocus
                className="input"
                placeholder="Ex. 180"
                value={actualEur}
                onChange={(e) => setActualEur(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="cost-modal-planned">
                Coût prévu (€, optionnel)
              </label>
              <input
                id="cost-modal-planned"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className="input"
                placeholder="Si vide = coût réel"
                value={plannedEur}
                onChange={(e) => setPlannedEur(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="cost-modal-category">
              Catégorie du budget
            </label>
            <select
              id="cost-modal-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value as BudgetCategory)}
            >
              {BUDGET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {BUDGET_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="cost-modal-notes">
              Notes sur le coût (optionnel)
            </label>
            <input
              id="cost-modal-notes"
              className="input"
              placeholder="Ex. Acompte versé, taxes incluses..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? 'Enregistrement...' : 'Enregistrer le coût'}
              </button>
              <button type="button" className="btn" onClick={onClose} disabled={submitting}>
                Annuler
              </button>
            </div>

            {linkedBudgets.length > 0 && (
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => void handleRemoveCost()}
                disabled={submitting}
              >
                <Trash2 size={14} />
                Retirer le coût
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
