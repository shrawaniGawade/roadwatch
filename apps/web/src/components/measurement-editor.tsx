'use client';

import { useState, type FormEvent } from 'react';
import type { Defect, Measurement } from '@roadwatch/domain';
import { Ruler } from 'lucide-react';
import { write } from '@/lib/api';
import { ErrorMessage, Field, Submit } from './ui';
import { partPixelSize, type Part } from './defect-parts';

type Key = 'lengthM' | 'widthM' | 'depthMm' | 'areaM2';
const FIELDS: { key: Key; label: string; unit: Measurement['unit']; min: string; max: string }[] = [
  { key: 'lengthM', label: 'Length (m)', unit: 'm', min: '0.001', max: '1000' },
  { key: 'widthM', label: 'Width (m)', unit: 'm', min: '0.001', max: '100' },
  { key: 'depthMm', label: 'Depth (mm)', unit: 'mm', min: '0.1', max: '3000' },
  { key: 'areaM2', label: 'Area (m²)', unit: 'm2', min: '0.0001', max: '100000' },
];

/** Show a stored number without float noise. Empty when unknown or in an unexpected unit. */
const shown = (m: Measurement | undefined, unit: Measurement['unit']) =>
  m && m.value != null && m.unit === unit ? String(Number(m.value.toFixed(4))) : '';

/** Plain-words origin of a stored measurement. */
function origin(m?: Measurement) {
  if (!m || m.value == null) return 'Not measured yet';
  if (m.method.includes('reviewer')) return 'Entered by a reviewer';
  if (m.method.includes('rectangle')) return 'Worked out from length × width';
  if (m.method === 'manual_report') return 'Entered in the report';
  return 'Measured by the model';
}

export default function MeasurementEditor({
  defect,
  part,
  onSaved,
}: {
  defect: Defect;
  /** The detected part this defect came from, if the original detection is known. */
  part?: Part;
  onSaved: (message: string) => Promise<void>;
}) {
  const current: Record<Key, Measurement> = {
    lengthM: defect.length,
    widthM: defect.width,
    depthMm: defect.depth,
    areaM2: defect.area,
  };
  const start = Object.fromEntries(
    FIELDS.map((f) => [f.key, shown(current[f.key], f.unit)]),
  ) as Record<Key, string>;
  const [draft, setDraft] = useState<Record<Key, string>>(start);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const px = partPixelSize(part);

  const changedKeys = FIELDS.filter((f) => draft[f.key].trim() !== start[f.key]).map((f) => f.key);
  // Length or width changed and the area box was left alone: the server recalculates the area.
  const recalculated =
    !changedKeys.includes('areaM2') &&
    (changedKeys.includes('lengthM') || changedKeys.includes('widthM'));
  const l = Number(draft.lengthM);
  const w = Number(draft.widthM);
  const preview = recalculated && l > 0 && w > 0 ? Number((l * w).toFixed(4)) : null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changedKeys.length) {
      setError('Change at least one value before saving.');
      return;
    }
    if (note.trim().length < 5) {
      setError('Say how the values were measured, in at least 5 characters.');
      return;
    }
    const body: Record<string, number | string> = {
      expectedVersion: defect.version,
      note: note.trim(),
    };
    for (const key of changedKeys) {
      const value = Number(draft[key]);
      if (draft[key].trim() === '' || !Number.isFinite(value) || value <= 0) {
        setError(
          'A changed value must be a number above zero. Restore the original to leave it as it was.',
        );
        return;
      }
      body[key] = value;
    }
    setBusy(true);
    setError('');
    try {
      await write(`/defects/${defect.id}/measurements`, body);
      await onSaved(`Measurements saved for ${defect.code}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Measurements could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="review-form measurement-editor" onSubmit={save}>
      <h3>
        <Ruler size={15} /> Edit measurements
      </h3>
      <p>
        Values the model measured are filled in for you. Change any box to correct it. Only changed
        values are saved, and they stay marked as estimates until independently verified.
      </p>
      {px && (
        <p className="measurement-px">
          Captured from the photo: the selected part is{' '}
          <b>
            {px.width} × {px.height} px
          </b>
          . This is its size on the picture, not on the road.
        </p>
      )}
      <div className="form-grid">
        {FIELDS.map((f) => (
          <Field key={f.key} label={f.label} hint={origin(current[f.key])}>
            <input
              name={f.key}
              type="number"
              inputMode="decimal"
              step="any"
              min={f.min}
              max={f.max}
              placeholder="Unknown"
              value={draft[f.key]}
              onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
            />
          </Field>
        ))}
      </div>
      {recalculated && (
        <p className="measurement-px">
          {preview != null
            ? `Area will be recalculated as ${preview} m² (length × width). Type an area to keep your own value.`
            : 'Enter both length and width to recalculate the area.'}
        </p>
      )}
      <Field label="How were these values measured?" wide>
        <textarea
          rows={2}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Describe the field measurement or reference used…"
        />
      </Field>
      <ErrorMessage>{error}</ErrorMessage>
      <div className="form-actions">
        <span>
          {changedKeys.length ? `${changedKeys.length} value(s) changed` : 'No changes yet'}
        </span>
        <Submit busy={busy}>Save measurements</Submit>
      </div>
    </form>
  );
}
