import { useState, type FormEvent } from 'react'
import { respondObservation, type Evaluation, type Observation } from '../../api/evaluation'
import { messagesFrom } from '../../lib/errors'
import { RESULT_LABELS, RESULT_TAGS, STAGE_LABELS } from '../../lib/evaluation'
import { formatDate, formatDateTime } from '../../lib/proposal'

type Props = {
  token: string
  projectId: number
  evaluations: Evaluation[]
  canRespond: boolean
  onResponded: (notice: string) => void
}

type ResponseProps = Pick<Props, 'token' | 'projectId' | 'onResponded'> & { observation: Observation }

function ResponseForm({ token, projectId, observation, onResponded }: ResponseProps) {
  const draft = observation.respuestas.find(response => !response.presentada_en)
  const [text, setText] = useState(draft?.respuesta ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) { setError('Escribe la respuesta.'); return }
    setSaving(true); setError('')
    try {
      await respondObservation(token, projectId, observation.id, text.trim())
      onResponded(`Respuesta a la observación ${observation.numero_punto} guardada. Se presenta al enviar la corrección.`)
    } catch (failure) { setError(messagesFrom(failure).join(' ')) }
    setSaving(false)
  }

  return <form onSubmit={event => void submit(event)} noValidate>
    {error && <div className="alert-error alert-flush" role="alert">{error}</div>}
    <label className="field">Respuesta a la observación {observation.numero_punto}
      <textarea rows={3} value={text} onChange={event => setText(event.target.value)}/>
    </label>
    <div className="form-actions"><button type="submit" className="secondary-button" disabled={saving}>{draft ? 'Actualizar respuesta' : 'Guardar respuesta'}</button></div>
  </form>
}

function ObservationItem({ observation, canRespond, ...rest }: ResponseProps & { canRespond: boolean }) {
  return <div className="event-summary stack-gap">
    <strong>{observation.numero_punto}. {observation.punto_observado}</strong>
    <p className="long-text">{observation.descripcion}</p>
    <small className="row-note">
      {observation.resuelta_en ? `Resuelta el ${formatDateTime(observation.resuelta_en)}` : 'Sin resolver'}
      {observation.plazo_subsanacion ? ` · Plazo: ${formatDate(observation.plazo_subsanacion)}` : ''}
    </small>
    {observation.respuestas.map(response => <p key={response.id} className="long-text">
      <em>Respuesta (versión {response.numero_version}{response.presentada_en ? '' : ', sin presentar'}):</em> {response.respuesta}
    </p>)}
    {canRespond && observation.pendiente_de_respuesta && <ResponseForm observation={observation} {...rest}/>}
  </div>
}

export function EvaluationHistory({ token, projectId, evaluations, canRespond, onResponded }: Props) {
  return <section className="data-card stack-gap" aria-label="Decisiones y observaciones">
    <div className="data-card-head"><div><h3>Decisiones y observaciones</h3><p>Cada decisión queda ligada a la versión que se revisó y no se modifica.</p></div></div>
    {evaluations.length === 0 ? <div className="empty-state">Todavía no hay decisiones.</div> : <div className="card-body">
      {evaluations.map(evaluation => <article key={evaluation.id} className="stack-gap" aria-label={`${STAGE_LABELS[evaluation.etapa]}, versión ${evaluation.numero_version}`}>
        <h4>{STAGE_LABELS[evaluation.etapa]} · versión {evaluation.numero_version} <span className={`small-tag ${RESULT_TAGS[evaluation.resultado]}`}>{RESULT_LABELS[evaluation.resultado]}</span></h4>
        <small className="row-note">{formatDateTime(evaluation.emitida_en)}{evaluation.revisor ? ` · ${evaluation.revisor}` : ''}</small>
        {evaluation.fundamento && <p className="long-text">{evaluation.fundamento}</p>}
        {evaluation.observaciones.map(observation => <ObservationItem key={observation.id} token={token} projectId={projectId}
          observation={observation} canRespond={canRespond} onResponded={onResponded}/>)}
      </article>)}
    </div>}
  </section>
}
