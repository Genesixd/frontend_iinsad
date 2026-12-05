import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { downloadAval, fetchAvales, registerAval, type Aval, type AvalType } from '../../api/evaluation'
import { DataTable, type Column } from '../../components/ui/DataTable'
import { saveBlob } from '../../lib/download'
import { messagesFrom } from '../../lib/errors'
import { AVAL_LABELS, formatSize, today, validateAvalFile } from '../../lib/evaluation'
import { formatDate, formatDateTime } from '../../lib/proposal'

type Props = { token: string; projectId: number; canRegister: boolean }

const EMPTY = {
  tipo: 'CTC' as AvalType, numero_resolucion: '', fecha_emision: '', organo_emisor: '', referencia_expediente: '', observaciones: '',
}

function missingFields(form: typeof EMPTY, file: File | null): string[] {
  return [
    !form.numero_resolucion.trim() && 'Indica el número del documento.',
    !form.organo_emisor.trim() && 'Indica quién lo emitió.',
    !form.fecha_emision && 'Indica la fecha de emisión.',
    form.fecha_emision > today() && 'La fecha de emisión no puede ser futura.',
    validateAvalFile(file),
  ].filter((message): message is string => !!message)
}

function AvalForm({ token, projectId, onSaved }: { token: string; projectId: number; onSaved: () => void }) {
  const [form, setForm] = useState(EMPTY)
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const set = (next: Partial<typeof EMPTY>) => setForm(current => ({ ...current, ...next }))

  async function submit(event: FormEvent) {
    event.preventDefault()
    const missing = missingFields(form, file)
    setErrors(missing)
    if (missing.length || !file) return
    setSaving(true)
    try {
      await registerAval(token, projectId, { ...form, archivo: file })
      onSaved()
    } catch (failure) { setErrors(messagesFrom(failure)); setSaving(false) }
  }

  return <form className="member-form" onSubmit={event => void submit(event)} noValidate aria-label="Registrar aval">
    <h4>Registrar aval</h4>
    {errors.length > 0 && <div className="alert-error alert-flush" role="alert">{errors.map(message => <div key={message}>{message}</div>)}</div>}
    <div className="form-grid">
      <label className="field">Tipo
        <select value={form.tipo} onChange={event => set({ tipo: event.target.value as AvalType })}>
          {Object.entries(AVAL_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="field">Número de resolución o documento
        <input maxLength={120} value={form.numero_resolucion} onChange={event => set({ numero_resolucion: event.target.value })}/>
      </label>
      <label className="field">Fecha de emisión
        <input type="date" max={today()} value={form.fecha_emision} onChange={event => set({ fecha_emision: event.target.value })}/>
      </label>
      <label className="field">Órgano emisor
        <input maxLength={240} value={form.organo_emisor} onChange={event => set({ organo_emisor: event.target.value })}/>
      </label>
      <label className="field">Referencia del expediente (opcional)
        <input maxLength={240} value={form.referencia_expediente} onChange={event => set({ referencia_expediente: event.target.value })}/>
      </label>
      <label className="field">Archivo PDF (hasta 10 MB)
        <input type="file" accept="application/pdf,.pdf" onChange={event => setFile(event.target.files?.[0] ?? null)}/>
      </label>
      <label className="field form-span">Observaciones (opcional)
        <textarea rows={2} value={form.observaciones} onChange={event => set({ observaciones: event.target.value })}/>
      </label>
    </div>
    <div className="form-actions"><button type="submit" className="primary-button" disabled={saving}><Upload size={14}/> {saving ? 'Subiendo…' : 'Registrar aval'}</button></div>
  </form>
}

export function AvalSection({ token, projectId, canRegister }: Props) {
  const [rows, setRows] = useState<Aval[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saved, setSaved] = useState(0)

  const load = useCallback(() => fetchAvales(token, projectId)
    .then(found => { setRows(found); setError('') })
    .catch((failure: unknown) => setError(messagesFrom(failure).join(' ')))
    .finally(() => setLoading(false)), [token, projectId])

  useEffect(() => { void load() }, [load])

  async function download(aval: Aval) {
    setError('')
    try { saveBlob(await downloadAval(token, projectId, aval.id), aval.nombre_original) }
    catch (failure) { setError(messagesFrom(failure).join(' ')) }
  }

  function saveDone() {
    setSaved(current => current + 1)
    setNotice('Aval registrado.')
    void load()
  }

  const columns: Column<Aval>[] = [
    { key: 'tipo', title: 'Aval', cell: row => <><strong>{AVAL_LABELS[row.tipo]}</strong><small className="row-note">Incorporación {row.numero_incorporacion}</small></> },
    { key: 'numero', title: 'Documento', cell: row => <>{row.numero_resolucion}<small className="row-note">{row.organo_emisor}</small></> },
    { key: 'fecha', title: 'Emitido', cell: row => formatDate(row.fecha_emision) },
    { key: 'registro', title: 'Registrado', cell: row => formatDateTime(row.creado_en) },
    { key: 'archivo', title: 'Archivo', cell: row => <button type="button" className="secondary-button" onClick={() => void download(row)}
      aria-label={`Descargar ${row.nombre_original}`}><Download size={13}/> PDF · {formatSize(row.tamano_bytes)}</button> },
  ]

  return <section className="data-card stack-gap team-card" aria-label="Avales registrados">
    <div className="data-card-head"><div><h3>Avales registrados</h3><p>Registro documental sin verificar: todavía no acredita que el aval esté cumplido.</p></div></div>
    {notice && <div className="alert-ok" role="status">{notice}</div>}
    {error && <div className="alert-error alert-inline" role="alert">{error}</div>}
    {loading ? <div className="empty-state">Cargando avales…</div> : <DataTable columns={columns} rows={rows} rowKey={row => row.id} emptyText="Todavía no hay avales registrados."/>}
    {canRegister && <AvalForm key={saved} token={token} projectId={projectId} onSaved={saveDone}/>}
  </section>
}
