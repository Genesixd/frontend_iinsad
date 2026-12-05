import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchPending, fetchToDesignate, type PendingReview, type Stage } from '../../api/evaluation'
import { useAuth } from '../../auth/useAuth'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { roleCanAccess } from '../../config/navigation'
import type { RoleCode } from '../../config/roles'
import { REVIEW_STATE_LABELS, REVIEW_STATE_TAGS, STAGE_LABELS } from '../../lib/evaluation'
import { formatDateTime } from '../../lib/proposal'
import { useRemoteList } from '../catalogs/useRemoteList'

const PAGE_SIZE = 20

type Inbox = { stage: Stage | null; title: string; description: string; empty: string; action: string }

const INBOXES: Partial<Record<RoleCode, Inbox>> = {
  RESPONSABLE_UNIDAD: {
    stage: 'AREA', title: 'Bandeja de la unidad', action: 'Revisar',
    description: 'Propuestas designadas a tu cuenta que esperan la revisión del área. Las más antiguas primero.',
    empty: 'No tienes propuestas esperando tu revisión.',
  },
  CTC: {
    stage: 'CTC', title: 'Bandeja del CTC', action: 'Evaluar',
    description: 'Propuestas designadas a tu cuenta que esperan el dictamen del CTC. Las más antiguas primero.',
    empty: 'No tienes propuestas esperando tu dictamen.',
  },
  DIRECCION: {
    stage: null, title: 'Propuestas por designar', action: 'Designar',
    description: 'Propuestas enviadas cuya etapa actual no tiene ningún revisor que pueda actuar.',
    empty: 'No hay propuestas esperando la designación de un revisor.',
  },
}

type Filters = { page: number }

function InboxList({ inbox, token }: { inbox: Inbox; token: string }) {
  const [filters, setFilters] = useState<Filters>({ page: 1 })
  const fetcher = (current: string, { page }: Filters) =>
    inbox.stage ? fetchPending(current, { page, etapa: inbox.stage }) : fetchToDesignate(current, { page })
  const { rows, count, loading, error, setLoading } = useRemoteList(fetcher, token, true, filters, () => setFilters({ page: 1 }))
  const goTo = (page: number) => { setLoading(true); setFilters({ page }) }
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE))

  const columns: Column<PendingReview>[] = [
    { key: 'titulo', title: 'Propuesta', cell: row => <>
      <Link className="table-link" to={`/evaluaciones/${row.proyecto}`}>{row.titulo}</Link>
      <small className="row-note">{row.codigo ?? 'Sin código'} · versión {row.numero_version}</small>
    </> },
    { key: 'unidad', title: 'Unidad', cell: row => <span title={row.unidad_nombre}>{row.unidad_codigo}</span> },
    { key: 'principal', title: 'Investigador principal', cell: row => row.investigador_principal ?? '—' },
    { key: 'estado', title: 'Estado', cell: row => <>
      <span className={`small-tag ${REVIEW_STATE_TAGS[row.estado_revision]}`}>{REVIEW_STATE_LABELS[row.estado_revision]}</span>
      {!inbox.stage && <small className="row-note">Falta revisor: {STAGE_LABELS[row.etapa]}</small>}
    </> },
    { key: 'envio', title: 'Enviada', cell: row => formatDateTime(row.enviada_en) },
    { key: 'acciones', title: 'Acciones', cell: row => <Link className="secondary-button" to={`/evaluaciones/${row.proyecto}`} aria-label={`${inbox.action} ${row.titulo}`}>{inbox.action}</Link> },
  ]

  return <div className="data-card">
    <div className="data-card-head"><div><h3>Pendientes</h3><p>{count} propuesta{count === 1 ? '' : 's'}.</p></div></div>
    {error && <div className="alert-error alert-inline" role="alert">{error}</div>}
    {loading ? <div className="empty-state">Cargando bandeja…</div> : !error && <DataTable columns={columns} rows={rows} rowKey={row => row.proyecto} emptyText={inbox.empty}/>}
    {totalPages > 1 && <div className="pager">
      <button type="button" className="secondary-button" disabled={filters.page <= 1} onClick={() => goTo(filters.page - 1)}>Anterior</button>
      <span>Página {filters.page} de {totalPages}</span>
      <button type="button" className="secondary-button" disabled={filters.page >= totalPages} onClick={() => goTo(filters.page + 1)}>Siguiente</button>
    </div>}
  </div>
}

export function EvaluationsPage() {
  const { session } = useAuth()
  const role = session?.activeRole
  const inbox = role && roleCanAccess(role, '/evaluaciones') ? INBOXES[role] : undefined

  if (!inbox) return <div className="content-area"><div className="message-panel"><h2>Acceso restringido</h2><p>Esta opción no está disponible para el rol seleccionado.</p></div></div>

  return <div className="content-area">
    <div className="section-heading"><div><span className="page-eyebrow">M03 · EVALUACIÓN</span><h2>{inbox.title}</h2><p>{inbox.description}</p></div></div>
    {session?.token ? <InboxList key={role} inbox={inbox} token={session.token}/>
      : <div className="message-panel"><h2>Requiere una cuenta</h2><p>El modo demostración no se conecta con Django.</p></div>}
  </div>
}
