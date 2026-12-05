import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, FilePlus2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { fetchExpedient, type Expedient } from '../../api/evaluation'
import { ApiError } from '../../api/http'
import { createVersion, fetchProject, type ProjectDetail, type Version } from '../../api/projects'
import { useAuth } from '../../auth/useAuth'
import { roleCanAccess } from '../../config/navigation'
import { messagesFrom } from '../../lib/errors'
import { REVIEW_STATE_LABELS, REVIEW_STATE_TAGS } from '../../lib/evaluation'
import { MEMBER_ROLE_LABELS, TEXT_FIELDS, formatDateTime, versionHistory } from '../../lib/proposal'
import { AvalSection } from './AvalSection'
import { DecisionForm } from './DecisionForm'
import { DesignationsSection } from './DesignationsSection'
import { EvaluationHistory } from './EvaluationHistory'

type Data = { project: ProjectDetail; expedient: Expedient }

function useExpedient(token: string | undefined, projectId: number) {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const validId = Number.isInteger(projectId) && projectId > 0

  const load = useCallback(async () => {
    if (!token || !validId) return
    try {
      const [project, expedient] = await Promise.all([fetchProject(token, projectId), fetchExpedient(token, projectId)])
      setData({ project, expedient })
      setError('')
    } catch (failure) {
      // Solo un 404 retira lo que ya se veía; otro fallo conserva los datos.
      const gone = failure instanceof ApiError && failure.status === 404
      if (gone) setData(null)
      setError(gone ? 'Este proyecto no existe o no tienes permiso para consultarlo.' : messagesFrom(failure).join(' '))
    }
  }, [token, projectId, validId])

  useEffect(() => { void load() }, [load])

  return { data, error: validId ? error : 'La dirección no corresponde a un proyecto.', load }
}

function VersionUnderReview({ version }: { version: Version }) {
  return <section className="data-card stack-gap" aria-label="Versión enviada">
    <div className="data-card-head"><div><h3>Versión {version.numero_version} · última enviada</h3><p>Enviada el {formatDateTime(version.enviada_en)} · Solo lectura</p></div></div>
    <div className="card-body"><dl className="detail-grid">
      {TEXT_FIELDS.map(field => <div key={field.key} className="detail-span"><dt>{field.label}</dt><dd className="long-text">{version[field.key] || '—'}</dd></div>)}
      <div className="detail-span"><dt>Equipo</dt><dd>{version.integrantes.map(member => `${member.persona.nombre_completo} (${MEMBER_ROLE_LABELS[member.funcion]})`).join('; ') || '—'}</dd></div>
    </dl></div>
  </section>
}

type BodyProps = Data & { token: string; reload: () => Promise<void> }

function ExpedientBody({ token, project, expedient, reload }: BodyProps) {
  const role = useAuth().session?.activeRole
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [opening, setOpening] = useState(false)
  const { permisos, estado_revision: state } = expedient
  const version = versionHistory(project).find(entry => entry.version.id === expedient.version_en_revision?.id)?.version
  const waiting = expedient.evaluaciones.some(evaluation => evaluation.observaciones.some(observation => observation.pendiente_de_respuesta))
  const supervises = role === 'DIRECCION' || role === 'ADMIN_TECNICO'

  function changed(message: string) {
    setNotice(message)
    setActionError('')
    void reload()
  }

  async function openCorrection() {
    setOpening(true); setActionError('')
    try {
      await createVersion(token, project.id)
      changed('Se abrió la versión de corrección. Responde cada observación y después edítala y envíala desde el proyecto.')
    } catch (failure) { setActionError(messagesFrom(failure).join(' ')) }
    setOpening(false)
  }

  return <>
    <div className="section-heading"><div><span className="page-eyebrow">M03 · {project.codigo ?? 'SIN CÓDIGO'} · {project.unidad_codigo}</span><h2>{project.titulo ?? '(Sin título visible)'}</h2></div>
      {state ? <span className={`small-tag ${REVIEW_STATE_TAGS[state]}`}>{REVIEW_STATE_LABELS[state]}</span> : <span className="small-tag tag-muted">Sin revisión</span>}</div>

    {notice && <div className="alert-ok alert-flush" role="status">{notice}</div>}
    {actionError && <div className="alert-error alert-flush" role="alert">{actionError}</div>}
    {state === 'PENDIENTE_ACTA' && <div className="info-banner">El CTC ya emitió su dictamen. Falta el acta que resuelve la presentación (todavía no está en el sistema).</div>}
    {waiting && project.permisos.crear_version && <div className="card-note alert-flush"><span>Para responder, abre primero la versión de corrección.</span>
      <button type="button" className="primary-button" disabled={opening} onClick={() => void openCorrection()}><FilePlus2 size={14}/> Crear corrección</button></div>}
    {waiting && permisos.responder && <div className="card-note alert-flush"><span>Responde cada observación y después envía la corrección.</span>
      <Link className="secondary-button" to={`/proyectos/${project.id}`}>Ir al proyecto para editar y enviar</Link></div>}

    {version && <VersionUnderReview version={version}/>}
    {permisos.evaluar && version && <DecisionForm key={`${version.id}-${permisos.evaluar}`} token={token} projectId={project.id} stage={permisos.evaluar} version={version} onDone={changed}/>}
    {supervises && <DesignationsSection token={token} projectId={project.id} canManage={role === 'DIRECCION' && permisos.designar} onChanged={changed}/>}
    <EvaluationHistory token={token} projectId={project.id} evaluations={expedient.evaluaciones} canRespond={permisos.responder} onResponded={changed}/>
    <AvalSection token={token} projectId={project.id} canRegister={role === 'DIRECCION' && permisos.registrar_aval}/>
  </>
}

/** Expediente de evaluación de un proyecto. Se entra desde «Evaluaciones» o desde el propio proyecto. */
export function ExpedientPage({ module }: { module: '/proyectos' | '/evaluaciones' }) {
  const projectId = Number(useParams().id)
  const { session } = useAuth()
  const allowed = !!session && roleCanAccess(session.activeRole, module)
  const token = allowed ? session?.token ?? undefined : undefined
  const { data, error, load } = useExpedient(token, projectId)

  const back = module === '/evaluaciones'
    ? <Link className="back-link" to="/evaluaciones"><ArrowLeft size={14}/> Volver a la bandeja</Link>
    : <Link className="back-link" to={`/proyectos/${projectId}`}><ArrowLeft size={14}/> Volver al proyecto</Link>

  if (!allowed) return <div className="content-area"><div className="message-panel"><h2>Acceso restringido</h2><p>Esta opción no está disponible para el rol seleccionado.</p></div></div>
  if (!token) return <div className="content-area">{back}<div className="message-panel"><h2>Requiere una cuenta</h2><p>El modo demostración no se conecta con Django.</p></div></div>
  if (error && !data) return <div className="content-area">{back}<div className="alert-error" role="alert">{error}</div></div>
  if (!data || data.project.id !== projectId) return <div className="content-area">{back}<div className="message-panel">Cargando expediente…</div></div>

  return <div className="content-area">
    {back}
    {error && <div className="alert-error alert-flush" role="alert">{error}</div>}
    <ExpedientBody key={projectId} token={token} project={data.project} expedient={data.expedient} reload={load}/>
  </div>
}
