/**
 * Tap-to-Fix screen (FR-1.17): every line the vision router read is a tap-to-edit button.
 * The merchant can change a name or price, add a missing line or delete a wrong one, then save.
 * When the router failed the screen starts empty and the list is typed in by hand.
 */

import { useState } from 'react';
import * as fix from './utils/tap-to-fix.js';
import { parsePrice } from './utils/currency.js';
import type { DraftLine, LineErrors } from './utils/tap-to-fix.js';
import type { PriceListItem } from './types.js';

export interface TapToFixProps {
  initialLines: DraftLine[];
  currency: string;
  /** Formats a price for display in the store currency. */
  formatMoney: (amount: number) => string;
  onSave: (items: PriceListItem[]) => void;
  onCancel: () => void;
}

let newLineCount = 0;

export function TapToFix({ initialLines, currency, formatMoney, onSave, onCancel }: TapToFixProps) {
  const [lines, setLines] = useState<DraftLine[]>(initialLines);
  const [openId, setOpenId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, LineErrors>>({});
  const [listError, setListError] = useState<string | null>(null);

  const update = (id: string, patch: Partial<DraftLine>) => {
    setLines(ls => ls.map(l => (l.id === id ? { ...l, ...patch } : l)));
    // Clear a field's error as soon as it is edited; it is checked again on Done or Save.
    setErrors(es => {
      if (!es[id]) return es;
      const next = { ...es, [id]: { ...es[id] } };
      if (patch.name !== undefined) delete next[id].name;
      if (patch.price !== undefined) delete next[id].price;
      return next;
    });
  };

  const finishLine = (line: DraftLine) => {
    const lineErrors = fix.checkLine(line, currency);
    if (lineErrors.name || lineErrors.price) {
      setErrors(es => ({ ...es, [line.id]: lineErrors }));
      return;
    }
    setErrors(es => {
      const { [line.id]: _done, ...rest } = es;
      return rest;
    });
    setOpenId(null);
  };

  const removeLine = (id: string) => {
    setLines(ls => ls.filter(l => l.id !== id));
    setErrors(es => {
      const { [id]: _removed, ...rest } = es;
      return rest;
    });
    setOpenId(null);
  };

  const addLine = () => {
    const line: DraftLine = { id: `fix-${Date.now()}-${++newLineCount}`, name: '', price: '' };
    setLines(ls => [...ls, line]);
    setListError(null);
    setOpenId(line.id);
  };

  const save = () => {
    const result = fix.checkDrafts(lines, currency);
    if (!result.ok) {
      setErrors(result.lineErrors);
      setListError(result.listError);
      const firstBad = lines.find(l => result.lineErrors[l.id]);
      if (firstBad) setOpenId(firstBad.id);
      return;
    }
    onSave(fix.toPriceList(result.items, currency));
  };

  const missingPrices = lines.filter(l => !l.price.trim()).length;
  const errorCount = Object.values(errors).filter(e => e.name || e.price).length;

  return (
    <section className="card stitch stitch--amber" aria-labelledby="fix-heading">
      <div className="card__head">
        <div>
          <p className="eyebrow eyebrow--amber">
            <span className="dot" aria-hidden="true" />
            Step 2 · Tap to fix
          </p>
          <h2 className="card__title" id="fix-heading">Check the price list</h2>
          <p className="card__sub">
            Tap a line to change its name or price. Add anything the photo missed and delete
            anything it got wrong. Prices are in {currency}.
          </p>
        </div>
        <span className="chip chip--amber">{lines.length} {lines.length === 1 ? 'item' : 'items'}</span>
      </div>

      {lines.length === 0 ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">✎</span>
          <p className="empty__title">No lines yet</p>
          <p className="empty__text">Tap Add item and type each name and price from the paper.</p>
        </div>
      ) : (
        <ul className="fix-list" aria-label="Price list lines">
          {lines.map((line, i) => (
            <li className="fix-item" key={line.id}>
              {openId === line.id ? (
                <LineEditor
                  line={line}
                  index={i}
                  currency={currency}
                  errors={errors[line.id]}
                  onChange={patch => update(line.id, patch)}
                  onDone={() => finishLine(line)}
                  onDelete={() => removeLine(line.id)}
                />
              ) : (
                <LineButton
                  line={line}
                  index={i}
                  currency={currency}
                  hasError={Boolean(errors[line.id]?.name || errors[line.id]?.price)}
                  formatMoney={formatMoney}
                  onOpen={() => {
                    if (openId) {
                      const current = lines.find(l => l.id === openId);
                      if (current) {
                        const e = fix.checkLine(current, currency);
                        if (e.name || e.price) setErrors(es => ({ ...es, [current.id]: e }));
                      }
                    }
                    setOpenId(line.id);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="stack stack--sm fix-actions">
        <button type="button" className="btn btn--ghost btn--block" onClick={addLine}>
          <span aria-hidden="true">＋</span>
          Add item
        </button>

        {missingPrices > 0 && (
          <div className="notice notice--amber">
            <span className="notice__icon" aria-hidden="true">✎</span>
            <span>
              {missingPrices} {missingPrices === 1 ? 'line has' : 'lines have'} no price yet.
              Add the price or delete the line.
            </span>
          </div>
        )}

        {(listError || errorCount > 0) && (
          <div className="notice notice--rose" role="alert">
            <span className="notice__icon" aria-hidden="true">⚠️</span>
            <span>
              {listError ?? `Fix ${errorCount} ${errorCount === 1 ? 'line' : 'lines'} before saving.`}
            </span>
          </div>
        )}

        <button type="button" className="btn btn--primary btn--block" onClick={save}>
          <span aria-hidden="true">✓</span>
          Save price list
        </button>
        <button type="button" className="btn btn--ghost btn--block" onClick={onCancel}>
          Discard changes
        </button>
        <p className="hint">
          Saving rebuilds the store from these lines. Orders are then checked, and price-locked,
          against these prices.
        </p>
      </div>
    </section>
  );
}

function LineButton({
  line,
  index,
  currency,
  hasError,
  formatMoney,
  onOpen,
}: {
  line: DraftLine;
  index: number;
  currency: string;
  hasError: boolean;
  formatMoney: (amount: number) => string;
  onOpen: () => void;
}) {
  const parsed = line.price.trim() ? parsePrice(line.price, currency) : null;
  const priceLabel = parsed !== null ? formatMoney(parsed) : line.price.trim() || 'No price';
  const name = line.name.trim() || 'Unnamed item';
  const state = hasError ? ' fix-line--error' : !line.price.trim() ? ' fix-line--missing' : '';

  return (
    <button
      type="button"
      className={`fix-line${state}`}
      onClick={onOpen}
      aria-label={`Edit line ${index + 1}: ${name}, ${priceLabel}`}
    >
      <span className="fix-line__idx tnum" aria-hidden="true">{index + 1}</span>
      <span className="fix-line__name">{name}</span>
      <span className="fix-line__price tnum">{priceLabel}</span>
      <span className="fix-line__edit" aria-hidden="true">✎ Edit</span>
    </button>
  );
}

function LineEditor({
  line,
  index,
  currency,
  errors,
  onChange,
  onDone,
  onDelete,
}: {
  line: DraftLine;
  index: number;
  currency: string;
  errors: LineErrors | undefined;
  onChange: (patch: Partial<DraftLine>) => void;
  onDone: () => void;
  onDelete: () => void;
}) {
  const nameId = `${line.id}-name`;
  const priceId = `${line.id}-price`;

  return (
    <div
      className="fix-edit"
      role="group"
      aria-label={`Line ${index + 1}`}
      onKeyDown={e => {
        // Enter in either box means Done, the way a phone keyboard's return key reads.
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          onDone();
        }
      }}
    >
      <div>
        <label className="label" htmlFor={nameId}>Item name</label>
        <input
          id={nameId}
          className="input"
          value={line.name}
          onChange={e => onChange({ name: e.target.value })}
          autoFocus
          autoComplete="off"
          aria-invalid={Boolean(errors?.name)}
          aria-describedby={errors?.name ? `${nameId}-error` : undefined}
        />
        {errors?.name && <p className="fix-error" id={`${nameId}-error`}>{errors.name}</p>}
      </div>
      <div>
        <label className="label" htmlFor={priceId}>Price ({currency})</label>
        <input
          id={priceId}
          className="input input--mono"
          value={line.price}
          onChange={e => onChange({ price: e.target.value })}
          placeholder={currency === 'JPY' ? '1200' : '12.50'}
          autoComplete="off"
          aria-invalid={Boolean(errors?.price)}
          aria-describedby={errors?.price ? `${priceId}-error` : `${priceId}-hint`}
        />
        {errors?.price
          ? <p className="fix-error" id={`${priceId}-error`}>{errors.price}</p>
          : <p className="hint" id={`${priceId}-hint`}>Shorthand like 2.5k works.</p>}
      </div>
      <div className="btn-row btn-row--grow">
        <button type="button" className="btn btn--primary btn--sm" onClick={onDone}>Done</button>
        <button type="button" className="btn btn--ghost btn--sm fix-delete" onClick={onDelete}>
          Delete line
        </button>
      </div>
    </div>
  );
}
