import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  designateReviewer, fetchCandidates, fetchDesignations, substituteReviewer, type Designation, type Stage,
} from '../../api/evaluation'
import type { PersonSummary } from '../../api/projects'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { messagesFrom } from '../../lib/errors'
import { STAGE_LABELS, takenReviewers, today } from '../../lib/evaluation'
import { formatDate } from '../../lib/proposal'

type Props = { token: string; projectId: number; canManage: boolean; onChanged: (notice: string) => void }

function designationStatus(designation: Designation) {
  if (designation.sustituida_en) return <span className="small-tag tag-muted">Sustituida</span>
  return designation.habilitada ? <span className="small-tag tag-positive">Puede decidir</span>
    : <span className="small-tag tag-warning">No puede decidir hoy</span>
}

type FormProps = {
  token: string
  projectId: number
  designations: Designation[]
  /** Con una designación, la sustituye y exige el motivo. */
  replacing: Designation | null
  onSaved: (notice: string) => void
  onCancel: () => void
}

function useCandidates(token: string, projectId: number, stage: Stage, onError: (message: string) => void) {
  const [candidates, setCandidates] = useState<PersonSummary[]>([])

  useEffect(() => {
    let cancelled = false
    setCandidates([])
    fetchCandidates(token, projectId, stage)
      .then(found => { if (!cancelled) setCandidates(found) })
      .catch((failure: unknown) => { if (!cancelled) onError(messagesFrom(failure).join(' ')) })
    return () => { cancelled = true }
  }, [token, projectId, stage, onError])

  return candidates
}

function PersonSelect({ people, value, onChange }: { people: PersonSummary[]; value: string; onChange: (value: string) => void }) {
  return <label className="field">Persona
    <select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{people.length ? 'Elige…' : 'Sin candidatos disponibles'}</option>
      {people.map(person => <option key={person.id} value={person.id}>{person.nombre_completo}</option>)}
    </select>
  </label>
}

function useReviewerForm({ token, projectId, designations, replacing, onSaved }: FormProps) {
  const [stage, setStage] = useState<Stage>(replacing?.etapa ?? 'AREA')
  const [person, setPerson] = useState('')
  const [until, setUntil] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const taken = takenReviewers(designations, stage, !!replacing)
  const available = useCandidates(token, projectId, stage, setError).filter(candidate => !taken.has(candidate.id))

  function chooseStage(next: Stage) {
    setStage(next)
    setPerson('')
    setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!person) { setError('Elige a la persona.'); return }
    if (replacing && !reason.trim()) { setError('Indica por qué se sustituye al revisor.'); return }
    setSaving(true); setError('')
    try {
      if (replacing) await substituteReviewer(token, projectId, replacing.id, { persona: Number(person), motivo: reason.trim() })
      else await designateReviewer(token, projectId, { persona: Number(person), etapa: stage, vigente_hasta: until || null })
      onSaved(replacing ? 'Revisor sustituido.' : 'Revisor designado.')
    } catch (failure) { setError(messagesFrom(failure).join(' ')); setSaving(false) }
  }

  return { stage, chooseStage, person, setPerson, until, setUntil, reason, setReason, error, saving, available, submit }
}

function ReviewerForm(props: FormProps) {
  const { replacing, onCancel } = props
  const form = useReviewerForm(props)

  const title = replacing ? 'Sustituir revisor' : 'Designar revisor'
  return <form className="member-form" onSubmit={event => void form.submit(event)} noValidate aria-label={title}>
    <h4>{replacing ? `Sustituir a ${replacing.persona.nombre_completo}` : title}</h4>
    {form.error && <div className="alert-error alert-flush" role="alert">{form.error}</div>}
    <div className="form-grid">
      <label className="field">Etapa
        <select value={form.stage} disabled={!!replacing} onChange={event => form.chooseStage(event.target.value as Stage)}>
          {Object.entries(STAGE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <PersonSelect people={form.available} value={form.person} onChange={form.setPerson}/>
      {replacing ? <label className="field form-span">Motivo
        <input value={form.reason} onChange={event => form.setReason(event.target.value)}/>
      </label> : <label className="field">Vigente hasta (opcional)
        <input type="date" min={today()} value={form.until} onChange={event => form.setUntil(event.target.value)}/>
      </label>}
    </div>
    <div className="form-actions">
      {replacing && <button type="button" className="secondary-button" onClick={onCancel}>Cancelar</button>}
      <button type="submit" className="primary-button" disabled={form.saving}>{replacing ? 'Sustituir' : 'Designar'}</button>
    </div>
  </form>
}

export function DesignationsSection({ token, projectId, canManage, onChanged }: Props) {
  const [rows, setRows] = useState<Designation[]>([])
  const [error, setError] = useState('')
  const [replacing, setReplacing] = useState<Designation | null>(null)
  const [saved, setSaved] = useState(0)

  const load = useCallback(() => fetchDesignations(token, projectId)
    .then(found => { setRows(found); setError('') })
    .catch((failure: unknown) => setError(messagesFrom(failure).join(' '))), [token, projectId])

  useEffect(() => { void load() }, [load])

  function done(notice: string) {
    setReplacing(null)
    setSaved(current => current + 1)
    void load()
    onChanged(notice)
  }

  const columns: Column<Designation>[] = [
    { key: 'etapa', title: 'Etapa', cell: row => STAGE_LABELS[row.etapa] },
    { key: 'persona', title: 'Persona', cell: row => <><strong>{row.persona.nombre_completo}</strong>
      {row.motivo && <small className="row-note">{row.motivo}</small>}</> },
    { key: 'periodo', title: 'Periodo', cell: row => `${formatDate(row.vigente_desde)} → ${row.vigente_hasta ? formatDate(row.vigente_hasta) : 'sin fin'}` },
    { key: 'estado', title: 'Estado', cell: designationStatus },
    { key: 'acciones', title: 'Acciones', cell: row => canManage && !row.sustituida_en
      ? <button type="button" className="secondary-button" onClick={() => setReplacing(row)} aria-label={`Sustituir a ${row.persona.nombre_completo}`}>Sustituir</button> : '—' },
  ]

  return <section className="data-card stack-gap team-card" aria-label="Revisores designados">
    <div className="data-card-head"><div><h3>Revisores designados</h3><p>El historial se conserva: sustituir no borra.</p></div></div>
    {error && <div className="alert-error alert-inline" role="alert">{error}</div>}
    <DataTable columns={columns} rows={rows} rowKey={row => row.id} emptyText="Todavía no hay revisores designados."/>
    {canManage && <ReviewerForm key={`${replacing?.id ?? 'new'}-${saved}`} token={token} projectId={projectId} designations={rows} replacing={replacing}
      onSaved={done} onCancel={() => setReplacing(null)}/>}
  </section>
}
