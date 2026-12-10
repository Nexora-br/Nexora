import { useCallback, useEffect, useMemo, useState } from 'react'
import { Award, CalendarDays, Clock3, Download, FileBadge2, Plus, RefreshCw, Search, ShieldCheck, X, UsersRound, FileDown } from 'lucide-react'
import { API_URL } from './apiConfig'

const nrOptions = [
  ['NR-01', 'Disposições Gerais e GRO'], ['NR-05', 'CIPA e prevenção ao assédio'], ['NR-06', 'Equipamentos de Proteção Individual'],
  ['NR-10', 'Instalações e serviços em eletricidade'], ['NR-11', 'Movimentação e armazenagem de materiais'], ['NR-12', 'Máquinas e equipamentos'],
  ['NR-18', 'Indústria da construção'], ['NR-20', 'Inflamáveis e combustíveis'], ['NR-33', 'Espaços confinados'], ['NR-35', 'Trabalho em altura'],
]
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const dateText = (value) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR') : '—'
const nrTitle = (code) => code === 'NR-33' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-33' : code === 'NR-35' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-35' : 'CERTIFICADO DE TREINAMENTO'

export function SafetyPage({ session, can, notify }) {
  const [employees, setEmployees] = useState([])
  const [certificates, setCertificates] = useState([])
  const [attendanceLists, setAttendanceLists] = useState([])
  const [attendanceCompany, setAttendanceCompany] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState('')
  const [selectedNrs, setSelectedNrs] = useState([])
  const [courseDetails, setCourseDetails] = useState({})
  const [showEmployeeForm, setShowEmployeeForm] = useState(false)
  const [employeeSaving, setEmployeeSaving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const headers = { Authorization: `Bearer ${session.token}` }
  const canViewCertificates = can('safety_certificates', 'view')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [employeeResponse, certificateResponse, attendanceResponse, companyResponse] = await Promise.all([
        fetch(`${API_URL}/safety/employees`, { headers }),
        canViewCertificates ? fetch(`${API_URL}/safety/certificates`, { headers }) : Promise.resolve(null),
        canViewCertificates ? fetch(`${API_URL}/safety/attendance-lists`, { headers }) : Promise.resolve(null),
        canViewCertificates ? fetch(`${API_URL}/safety/company`, { headers }) : Promise.resolve(null),
      ])
      const employeeRows = await employeeResponse.json()
      if (!employeeResponse.ok) throw new Error(employeeRows.error || 'Não foi possível carregar os funcionários.')
      let certificateRows = []
      if (certificateResponse) {
        certificateRows = await certificateResponse.json()
        if (!certificateResponse.ok) throw new Error(certificateRows.error || 'Não foi possível carregar os certificados.')
      }
      let attendanceRows = []
      if (attendanceResponse) { attendanceRows = await attendanceResponse.json(); if (!attendanceResponse.ok) throw new Error(attendanceRows.error || 'Não foi possível carregar as listas de presença.') }
      const companyRows = companyResponse ? await companyResponse.json() : null
      if (companyResponse && !companyResponse.ok) throw new Error(companyRows.error || 'Não foi possível carregar os dados da empresa.')
      setEmployees(employeeRows); setCertificates(certificateRows); setAttendanceLists(attendanceRows); setAttendanceCompany(companyRows)
      setSelectedEmployee((current) => current && employeeRows.some((item) => item.id === current) ? current : employeeRows[0]?.id || '')
    } catch (loadError) { setError(loadError.message || 'Não foi possível carregar os dados.') }
    setLoading(false)
  }, [session.token, canViewCertificates])

  useEffect(() => { load() }, [load])

  async function issueCertificates(event) {
    event.preventDefault()
    if (!selectedNrs.length) return notify('Selecione pelo menos uma NR para emitir.')
    setSaving(true)
    try {
      const response = await fetch(`${API_URL}/safety/certificates`, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ employee_id: selectedEmployee, certificates: selectedNrs.map((nr_code) => ({ nr_code, workload_hours: Number(courseDetails[nr_code]?.workload_hours), course_start_date: courseDetails[nr_code]?.course_start_date, course_end_date: courseDetails[nr_code]?.course_end_date, issue_date: courseDetails[nr_code]?.issue_date, expires_at: courseDetails[nr_code]?.expires_at || null })) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Não foi possível emitir os certificados.')
      setSelectedNrs([]); setCourseDetails({}); await load(); notify(`${result.length} certificado(s) emitido(s).`)
    } catch (saveError) { notify(saveError.message || 'Não foi possível emitir os certificados.') }
    setSaving(false)
  }

  async function downloadCertificate(certificate) {
    try {
      const response = await fetch(`${API_URL}/safety/certificates/${certificate.id}/download`, { headers })
      if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Não foi possível baixar o certificado.') }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a')
      anchor.href = url; anchor.download = `certificado-${certificate.nr_code.toLowerCase()}-${certificate.id}.pdf`; anchor.click(); URL.revokeObjectURL(url)
    } catch (downloadError) { notify(downloadError.message || 'Não foi possível baixar o certificado.') }
  }

  const employee = employees.find((item) => item.id === selectedEmployee)
  const selectedNr = selectedNrs[0]
  const filteredCertificates = useMemo(() => certificates.filter((item) => `${item.employee_name} ${item.nr_code} ${item.course_name}`.toLowerCase().includes(query.toLowerCase())), [certificates, query])
  const validCertificates = certificates.filter((item) => !item.expires_at || item.expires_at.slice(0, 10) >= today()).length
  const expiredCertificates = certificates.length - validCertificates
  const selectedInfo = nrOptions.find(([code]) => code === selectedNr)
  const updateCourse = (code, field, value) => setCourseDetails((current) => ({ ...current, [code]: { ...current[code], [field]: value } }))

  async function createEmployee(event) {
    event.preventDefault(); setEmployeeSaving(true)
    try {
      const response = await fetch(`${API_URL}/safety/employees`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Não foi possível cadastrar o funcionário.')
      setEmployees((current) => [...current, result].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')))
      setSelectedEmployee(result.id); setShowEmployeeForm(false); notify('Funcionário cadastrado e selecionado para emissão.')
    } catch (problem) { notify(problem.message || 'Não foi possível cadastrar o funcionário.') }
    setEmployeeSaving(false)
  }

  return <div className="safety-page">
    <div className="section-heading"><div><span className="section-kicker">SAÚDE E SEGURANÇA DO TRABALHO</span><h1>Certificados</h1><p>Emita, consulte e baixe certificados de treinamento dos funcionários.</p></div><button className="outline-button" onClick={load}><RefreshCw size={15} /> Atualizar</button></div>
    {error && <div className="data-state" role="alert">{error}<button className="blue-button" onClick={load}>Tentar novamente</button></div>}

    <div className="safety-summary">
      <div><span className="safety-stat-icon"><FileBadge2 size={17} /></span><span>Certificados emitidos</span><strong>{certificates.length}</strong></div>
      <div><span className="safety-stat-icon"><ShieldCheck size={17} /></span><span>Dentro da validade</span><strong>{validCertificates}</strong></div>
      <div><span className="safety-stat-icon warning"><CalendarDays size={17} /></span><span>Vencidos</span><strong>{expiredCertificates}</strong></div>
    </div>

    {can('safety_certificates', 'create') && <div className="safety-workspace">
      <form className="panel safety-form" onSubmit={issueCertificates}>
        <div className="safety-panel-heading"><div><h2>Emitir certificado</h2><p>Os dados da pessoa e da empresa são preenchidos a partir dos cadastros.</p></div><span className="safety-heading-icon"><Award size={18} /></span></div>
        <div className="safety-employee-select"><label className="field"><span>Funcionário</span><select value={selectedEmployee} onChange={(event) => setSelectedEmployee(event.target.value)} required><option value="">Selecione um funcionário</option>{employees.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status !== 'ATIVO' ? ` · ${item.status}` : ''}</option>)}</select></label><button type="button" className="outline-button safety-add-employee" onClick={() => setShowEmployeeForm(true)}><Plus size={14} /> Novo funcionário</button></div>
        <div className="safety-form-grid">
          <label className="field"><span>CPF</span><input value={employee?.document || 'Não informado no cadastro'} readOnly /></label>
          <label className="field"><span>Cargo</span><input value={employee?.job_title || 'Não informado no cadastro'} readOnly /></label>
          <label className="field"><span>Setor</span><input value={employee?.department || 'Não informado no cadastro'} readOnly /></label>
        </div>
        <div className="safety-nr-heading"><strong>Normas regulamentadoras</strong><span>Selecione uma ou mais normas e informe a carga horária de cada treinamento.</span></div>
        <div className="safety-nr-list">{nrOptions.map(([code, label]) => <div className={`safety-nr-option ${selectedNrs.includes(code) ? 'selected' : ''}`} key={code}><label className="safety-nr-choice"><input type="checkbox" checked={selectedNrs.includes(code)} onChange={(event) => { setSelectedNrs((current) => event.target.checked ? [...current, code] : current.filter((item) => item !== code)); if (event.target.checked) setCourseDetails((current) => ({ ...current, [code]: { course_start_date: today(), course_end_date: today(), issue_date: today(), expires_at: '', workload_hours: '' } })) }} /><span><b>{code}</b><small>{label}</small></span></label>{selectedNrs.includes(code) && <div className="safety-course-fields"><label className="field"><span>Início do curso</span><input type="date" required value={courseDetails[code]?.course_start_date || ''} onChange={(event) => updateCourse(code, 'course_start_date', event.target.value)} /></label><label className="field"><span>Fim do curso</span><input type="date" required min={courseDetails[code]?.course_start_date} value={courseDetails[code]?.course_end_date || ''} onChange={(event) => updateCourse(code, 'course_end_date', event.target.value)} /></label><label className="field"><span>Emissão</span><input type="date" required value={courseDetails[code]?.issue_date || ''} onChange={(event) => updateCourse(code, 'issue_date', event.target.value)} /></label><label className="field"><span>Validade (opcional)</span><input type="date" min={courseDetails[code]?.issue_date} value={courseDetails[code]?.expires_at || ''} onChange={(event) => updateCourse(code, 'expires_at', event.target.value)} /></label><label className="field safety-hours-field"><span>Carga horária</span><input className="safety-hours" type="number" min="0.5" max="1000" step="0.5" required placeholder="Horas" value={courseDetails[code]?.workload_hours || ''} onChange={(event) => updateCourse(code, 'workload_hours', event.target.value)} /></label></div>}</div>)}</div>
        <div className="safety-form-footer"><span><ShieldCheck size={14} /> Salvo no cadastro do funcionário</span><button className="blue-button" disabled={saving || loading || !employees.length}>{saving ? 'Emitindo...' : `Emitir ${selectedNrs.length || ''} certificado(s)`}</button></div>
      </form>

      <aside className="safety-preview-wrap"><div className="safety-preview-label"><span>PRÉVIA DO MODELO</span><small>Certificado A4 paisagem</small></div><div className="safety-certificate-preview"><div className="safety-cert-frame"><div className="safety-cert-top"><span className="safety-cert-nr">{selectedNr || 'NR —'}</span></div><div className="safety-cert-center"><span className="safety-cert-overline">CERTIFICADO DE CONCLUSÃO</span><h2>{nrTitle(selectedNr || '')}</h2><p>Certificamos que</p><strong>{employee?.name || 'Nome do funcionário'}</strong><div className="safety-cert-rule" /><p>concluiu com aproveitamento o treinamento de</p><b>{selectedInfo?.[1] || 'Norma regulamentadora'}</b></div><div className="safety-cert-bottom"><span><i />Instrutor responsável</span><span><i />Empresa</span></div></div></div><p className="safety-preview-note">O PDF inclui período do curso, carga horária, data de emissão e validade de cada certificado.</p></aside>
    </div>}

    <SafetyAttendanceSection employees={employees} lists={attendanceLists} company={attendanceCompany} session={session} canCreate={can('safety_certificates', 'create')} canView={canViewCertificates} notify={notify} onCreated={(list) => setAttendanceLists((current) => [list, ...current])} />

    {showEmployeeForm && <div className="modal-bg" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowEmployeeForm(false) }}><form className="modal safety-quick-employee" onSubmit={createEmployee}><div className="safety-quick-heading"><div><h3>Novo funcionário</h3><p>Cadastre os dados principais e continue a emissão.</p></div><button type="button" aria-label="Fechar" onClick={() => setShowEmployeeForm(false)}><X size={17} /></button></div><label className="field"><span>Nome completo</span><input name="name" required maxLength="160" autoFocus /></label><div className="safety-quick-grid"><label className="field"><span>CPF (opcional)</span><input name="document" maxLength="20" /></label><label className="field"><span>Cargo (opcional)</span><input name="job_title" /></label><label className="field"><span>Setor (opcional)</span><input name="department" /></label></div><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setShowEmployeeForm(false)}>Cancelar</button><button className="blue-button" disabled={employeeSaving}>{employeeSaving ? 'Salvando…' : 'Cadastrar e selecionar'}</button></div></form></div>}

    {canViewCertificates && <section className="panel safety-history"><div className="safety-panel-heading"><div><h2>Histórico de certificados</h2><p>Documentos emitidos para os funcionários da empresa.</p></div><label className="safety-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pessoa ou NR" /></label></div>{loading ? <div className="employee-empty">Carregando certificados…</div> : !filteredCertificates.length ? <div className="employee-empty">{certificates.length ? 'Nenhum certificado corresponde à busca.' : 'Os certificados emitidos aparecerão aqui.'}</div> : <div className="safety-certificate-list">{filteredCertificates.map((item) => <article className="safety-certificate-row" key={item.id}><span className="safety-row-icon"><FileBadge2 size={17} /></span><div className="safety-row-main"><b>{item.employee_name}</b><small>{item.course_name} · Curso {dateText(item.course_start_date || item.issue_date)} a {dateText(item.course_end_date || item.issue_date)}</small></div><span className="safety-nr-badge">{item.nr_code}</span><span className="safety-row-meta"><Clock3 size={13} /> {item.workload_hours}h</span><span className="safety-row-meta">Emitido em {dateText(item.issue_date)}</span><em className={`status ${item.expires_at && item.expires_at.slice(0, 10) < today() ? 'red' : 'green'}`}>{item.expires_at && item.expires_at.slice(0, 10) < today() ? 'Vencido' : item.expires_at ? `Válido até ${dateText(item.expires_at)}` : 'Sem vencimento'}</em><button className="table-action" onClick={() => downloadCertificate(item)}><Download size={14} /> PDF</button></article>)}</div>}</section>}
  </div>
}


function SafetyAttendancePreview({ employees, course }) {
  const { company, draft } = course
  return <div className="safety-attendance-preview"><div className="safety-attendance-paper"><div className="safety-attendance-paper-frame" /><div className="safety-attendance-letterhead"><span>{company?.admission_logo_data_url ? <img src={company.admission_logo_data_url} alt="Logo da empresa" /> : (company?.trade_name || company?.legal_name || 'Empresa')}</span><h3>LISTA DE PRESENÇA</h3><b>{course.nrCode || 'TREINAMENTO'}</b></div><div className="safety-attendance-company"><b>{company?.trade_name || company?.legal_name || course.session.companyName}</b><small>CNPJ: {company?.cnpj || 'Não informado'}</small></div><div className="safety-attendance-meta"><b>Treinamento:</b> {course.courseName || 'Nome do treinamento'}<br /><b>Data:</b> {dateText(draft.course_start_date)}{draft.course_end_date !== draft.course_start_date ? ` a ${dateText(draft.course_end_date)}` : ''} &nbsp; <b>Carga horária:</b> {draft.workload_hours || '—'} h<br /><b>Tipo:</b> {draft.course_type || '—'} &nbsp; <b>Local:</b> {draft.location || '—'}<br /><b>Instrutor(es):</b> {[draft.instructor_name, draft.instructor2_name].filter(Boolean).join(' / ') || '—'}</div><table><thead><tr><th>Nº</th><th>Nome completo</th><th>CPF</th><th>Função</th><th>Assinatura</th></tr></thead><tbody>{employees.map((employee, index) => <tr key={employee.id}><td>{index + 1}</td><td>{employee.name}</td><td>{employee.document || '—'}</td><td>{employee.job_title || '—'}</td><td /></tr>)}{!employees.length && <tr><td colSpan="5">Selecione os participantes da turma.</td></tr>}</tbody></table></div><p>Prévia do documento · o PDF também inclui o conteúdo programático e os campos de assinatura do instrutor e da empresa.</p><details><summary>Prévia do conteúdo programático</summary><pre>{draft.content || 'Conteúdo programático não informado.'}</pre></details></div>
}

function SafetyAttendanceSection({ employees, lists, company, session, canCreate, canView, notify, onCreated }) {
  const [selectedEmployees, setSelectedEmployees] = useState([])
  const [nrCode, setNrCode] = useState('')
  const [courseName, setCourseName] = useState('')
  const [draft, setDraft] = useState(() => ({ course_start_date: today(), course_end_date: today(), workload_hours: '', course_type: 'Admissional', location: '', instructor_name: session.userName || '', instructor2_name: '', content: '' }))
  const [saving, setSaving] = useState(false)
  const headers = { Authorization: `Bearer ${session.token}` }
  const activeEmployees = employees.filter((employee) => employee.status === 'ATIVO')
  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    try {
      const response = await fetch(`${API_URL}/safety/attendance-lists`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ course_name: courseName, nr_code: nrCode, ...draft, workload_hours: Number(draft.workload_hours), employee_ids: selectedEmployees }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar a lista de presença.')
      onCreated(result); setCourseName(''); setNrCode(''); notify('Lista de presença criada.')
    } catch (error) { notify(error.message || 'Não foi possível salvar a lista de presença.') }
    setSaving(false)
  }
  async function download(list) {
    try {
      const response = await fetch(`${API_URL}/safety/attendance-lists/${list.id}/download`, { headers })
      if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Não foi possível baixar a lista.') }
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `lista-presenca-${list.nr_code || 'curso'}-${list.id}.pdf`; anchor.click(); URL.revokeObjectURL(url)
    } catch (error) { notify(error.message || 'Não foi possível baixar a lista.') }
  }
  return <section className="panel safety-attendance-panel">
    <div className="safety-panel-heading"><div><h2>Listas de presença</h2><p>Monte a turma do treinamento e gere uma folha pronta para assinatura dos participantes.</p></div><span className="safety-heading-icon"><UsersRound size={18} /></span></div>
    {canCreate && <form className="safety-attendance-form" onSubmit={submit}>
      <div className="safety-attendance-fields">
        <label className="field"><span>Norma regulamentadora</span><select value={nrCode} onChange={(event) => { setNrCode(event.target.value); const option = nrOptions.find(([code]) => code === event.target.value); if (option) setCourseName(option[1]) }}><option value="">Outro curso</option>{nrOptions.map(([code, title]) => <option key={code} value={code}>{code} · {title}</option>)}</select></label>
        <label className="field"><span>Curso</span><input value={courseName} onChange={(event) => setCourseName(event.target.value)} required maxLength={200} placeholder="Nome do treinamento" /></label>
        <label className="field"><span>Início</span><input name="course_start_date" type="date" required value={draft.course_start_date} onChange={(event) => setDraft((current) => ({ ...current, course_start_date: event.target.value }))} /></label>
        <label className="field"><span>Fim</span><input name="course_end_date" type="date" required min={draft.course_start_date} value={draft.course_end_date} onChange={(event) => setDraft((current) => ({ ...current, course_end_date: event.target.value }))} /></label>
        <label className="field"><span>Carga horária</span><input name="workload_hours" type="number" min="0.5" max="1000" step="0.5" required placeholder="Horas" value={draft.workload_hours} onChange={(event) => setDraft((current) => ({ ...current, workload_hours: event.target.value }))} /></label>
        <label className="field"><span>Tipo</span><select name="course_type" value={draft.course_type} required onChange={(event) => setDraft((current) => ({ ...current, course_type: event.target.value }))}><option>Admissional</option><option>Mudança de função</option><option>Periódico</option></select></label><label className="field"><span>Local (cidade e UF)</span><input name="location" maxLength="200" placeholder="Cidade - UF" value={draft.location} onChange={(event) => setDraft((current) => ({ ...current, location: event.target.value }))} /></label><label className="field"><span>Instrutor 1</span><input name="instructor_name" required value={draft.instructor_name} maxLength="160" onChange={(event) => setDraft((current) => ({ ...current, instructor_name: event.target.value }))} /></label><label className="field"><span>Instrutor 2 (opcional)</span><input name="instructor2_name" maxLength="160" value={draft.instructor2_name} onChange={(event) => setDraft((current) => ({ ...current, instructor2_name: event.target.value }))} /></label>
      </div>
      <label className="field safety-attendance-content-field"><span>Conteúdo programático</span><textarea name="content" rows="4" maxLength="10000" placeholder="Tópicos abordados no treinamento" value={draft.content} onChange={(event) => setDraft((current) => ({ ...current, content: event.target.value }))} /></label>
      <div className="safety-attendance-participants"><div><strong>Participantes vinculados à turma ({selectedEmployees.length})</strong><button type="button" className="table-action" onClick={() => setSelectedEmployees(selectedEmployees.length === activeEmployees.length ? [] : activeEmployees.map((employee) => employee.id))}>{selectedEmployees.length === activeEmployees.length ? 'Desmarcar todos' : 'Selecionar todos'}</button></div><div className="safety-attendance-roster">{activeEmployees.map((employee) => <label key={employee.id}><input type="checkbox" checked={selectedEmployees.includes(employee.id)} onChange={(event) => setSelectedEmployees((current) => event.target.checked ? [...current, employee.id] : current.filter((id) => id !== employee.id))} /><span>{employee.name}<small>{employee.job_title || 'Cargo não informado'}</small></span></label>)}{!activeEmployees.length && <span className="employee-empty">Cadastre funcionários ativos para incluí-los na turma.</span>}</div></div>
      <div className="safety-form-footer"><span><ShieldCheck size={14} /> PDF com CPF e campo de assinatura</span><button className="blue-button" disabled={saving || !selectedEmployees.length}>{saving ? 'Salvando…' : 'Criar lista de presença'}</button></div>
    </form>}
    {canCreate && <SafetyAttendancePreview employees={employees.filter((employee) => selectedEmployees.includes(employee.id))} course={{ courseName, nrCode, company, session, draft }} />}{canView && <div className="safety-attendance-history">{lists.length ? lists.map((list) => <article key={list.id}><span className="safety-row-icon"><FileBadge2 size={17} /></span><div className="safety-row-main"><b>{list.course_name}</b><small>{[list.nr_code, `${dateText(list.course_start_date)} a ${dateText(list.course_end_date)}`, `${list.workload_hours} horas`, list.instructor_name].filter(Boolean).join(' · ')}</small></div><span className="safety-row-meta">{list.attendee_count} participante(s)</span><button className="table-action" onClick={() => void download(list)}><FileDown size={14} /> PDF / imprimir</button></article>) : <div className="employee-empty">As listas de presença criadas aparecerão aqui.</div>}</div>}
  </section>
}
