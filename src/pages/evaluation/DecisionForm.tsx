import { useState, type FormEvent } from 'react'
import { Plus, Send, Trash2 } from 'lucide-react'
import { emitDecision, type Result, type Stage } from '../../api/evaluation'
import { messagesFrom } from '../../lib/errors'
import {
  POINT_MAX, RESULTS_BY_STAGE, RESULT_LABELS, STAGE_LABELS, emptyObservation, today, validateDecision,
  type ObservationForm,
} from '../../lib/evaluation'

type Props = {
  token: string
  projectId: number
  stage: Stage
  version: { id: number; numero_version: number }
  onDone: (notice: string) => void
}

function ObservationFields({ index, item, onChange, onRemove }: {
  index: number; item: ObservationForm; onChange: (next: Partial<ObservationForm>) => void; onRemove: (() => void) | null
}) {
  return <fieldset className="check-group stack-gap">
    <legend>Observación {index + 1}</legend>
    <label className="field">Punto observado
      <input maxLength={POINT_MAX} value={item.punto_observado} onChange={event => onChange({ punto_observado: event.target.value })}/>
    </label>
    <label className="field">Descripción
      <textarea rows={2} value={item.descripcion} onChange={event => onChange({ descripcion: event.target.value })}/>
    </label>
    <label className="field">Plazo de subsanación (opcional)
      <input type="date" min={today()} value={item.plazo_subsanacion} onChange={event => onChange({ plazo_subsanacion: event.target.value })}/>
    </label>
    {onRemove && <button type="button" className="link-button" onClick={onRemove}><Trash2 size={12}/> Quitar observación {index + 1}</button>}
  </fieldset>
}

export function DecisionForm({ token, projectId, stage, version, onDone }: Props) {
  const [result, setResult] = useState<Result | ''>('')
  const [reason, setReason] = useState('')
  const [observations, setObservations] = useState<ObservationForm[]>([emptyObservation()])
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const observed = result === 'OBSERVADO'

  const change = (index: number, next: Partial<ObservationForm>) =>
    setObservations(current => current.map((item, position) => position === index ? { ...item, ...next } : item))

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = validateDecision(result, reason, observations)
    setErrors(found)
    if (found.length || !result) return
    if (!window.confirm(`¿Emitir «${RESULT_LABELS[result]}» sobre la versión ${version.numero_version}? La decisión no se podrá modificar.`)) return
    setSaving(true)
    try {
      await emitDecision(token, projectId, {
        version: version.id, resultado: result, fundamento: reason.trim(),
        observaciones: observed ? observations.map(item => ({
          punto_observado: item.punto_observado.trim(), descripcion: item.descripcion.trim(),
          plazo_subsanacion: item.plazo_subsanacion || null,
        })) : [],
      })
      onDone(`Decisión «${RESULT_LABELS[result]}» emitida sobre la versión ${version.numero_version}.`)
    } catch (failure) {
      setErrors(messagesFrom(failure))
      setSaving(false)
    }
  }

  return <section className="data-card stack-gap" aria-label="Emitir decisión">
    <div className="data-card-head"><div><h3>{STAGE_LABELS[stage]}</h3><p>Decides sobre la versión {version.numero_version}, tal como se envió.</p></div></div>
    <form className="card-body" onSubmit={event => void submit(event)} noValidate>
      {errors.length > 0 && <div className="alert-error alert-flush" role="alert">{errors.map(message => <div key={message}>{message}</div>)}</div>}
      <div className="form-grid">
        <label className="field">Resultado
          <select value={result} onChange={event => setResult(event.target.value as Result | '')}>
            <option value="">Elige…</option>
            {RESULTS_BY_STAGE[stage].map(value => <option key={value} value={value}>{RESULT_LABELS[value]}</option>)}
          </select>
        </label>
        <label className="field form-span">Fundamento{result === 'NO_APROBADO' ? '' : ' (opcional)'}
          <textarea rows={3} value={reason} onChange={event => setReason(event.target.value)}/>
        </label>
      </div>

      {observed && observations.map((item, index) => <ObservationFields key={index} index={index} item={item}
        onChange={next => change(index, next)}
        onRemove={observations.length > 1 ? () => setObservations(current => current.filter((_, position) => position !== index)) : null}/>)}

      <div className="form-actions stack-gap">
        {observed && <button type="button" className="secondary-button" onClick={() => setObservations(current => [...current, emptyObservation()])}><Plus size={13}/> Otra observación</button>}
        <button type="submit" className="primary-button" disabled={saving}><Send size={14}/> {saving ? 'Emitiendo…' : 'Emitir decisión'}</button>
      </div>
    </form>
  </section>
}
