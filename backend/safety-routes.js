const express = require('express')
const PDFDocument = require('pdfkit')

const nrCatalog = [
  ['NR-01', 'Disposições Gerais e Gerenciamento de Riscos Ocupacionais'],
  ['NR-05', 'Comissão Interna de Prevenção de Acidentes e de Assédio'],
  ['NR-06', 'Equipamentos de Proteção Individual'],
  ['NR-10', 'Segurança em Instalações e Serviços em Eletricidade'],
  ['NR-11', 'Transporte, Movimentação, Armazenagem e Manuseio de Materiais'],
  ['NR-12', 'Segurança no Trabalho em Máquinas e Equipamentos'],
  ['NR-18', 'Segurança e Saúde no Trabalho na Indústria da Construção'],
  ['NR-20', 'Segurança e Saúde no Trabalho com Inflamáveis e Combustíveis'],
  ['NR-33', 'Segurança e Saúde nos Trabalhos em Espaços Confinados'],
  ['NR-35', 'Trabalho em Altura'],
]
const catalog = new Map(nrCatalog)
const monthNames = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const dateLong = (value) => { const [year, month, day] = String(value || '').slice(0, 10).split('-').map(Number); return `${day} de ${monthNames[month - 1]} de ${year}` }
function companySite(company) { const companyName = company.trade_name || company.company_name || company.legal_name; const address = [company.address, company.address_number, company.district].filter(Boolean).join(', '); const city = [company.city, company.state].filter(Boolean).join('/'); const detail = [address, city].filter(Boolean).join(' - '); return detail ? `${companyName} - ${detail}` : companyName }
function drawCenteredFit(pdf, value, x, y, width, maxSize = 15, minSize = 9) { let size = maxSize; pdf.font('Helvetica-Bold'); while (size > minSize && pdf.widthOfString(value, { size }) > width - 8) size -= 0.5; pdf.fontSize(size).text(value, x, y, { width, align: 'center', lineBreak: false }) }
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

function buildCertificatePdf(certificates) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, autoFirstPage: false })
    const chunks = []
    pdf.on('data', (chunk) => chunks.push(chunk))
    pdf.on('end', () => resolve(Buffer.concat(chunks)))
    pdf.on('error', reject)
    for (const certificate of certificates) {
      pdf.addPage({ size: 'A4', layout: 'landscape', margin: 0 })
      const pageWidth = pdf.page.width
      const pageHeight = pdf.page.height
      const forest = '#285b49'
      const gold = '#b47b25'
      const ink = '#18342d'
      const muted = '#64766d'
      const company = certificate.company_name || certificate.legal_name
      const fullDate = dateLong(certificate.issue_date)
      const site = companySite(certificate)
      const title = certificate.nr_code === 'NR-33' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-33' : certificate.nr_code === 'NR-35' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-35' : 'CERTIFICADO DE TREINAMENTO'
      const margin = 24
      pdf.rect(0, 0, pageWidth, pageHeight).fill('#fcfaf4')
      pdf.lineWidth(2.3).strokeColor(forest).rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2).stroke()
      pdf.lineWidth(0.8).strokeColor(gold).rect(margin + 8, margin + 8, pageWidth - (margin + 8) * 2, pageHeight - (margin + 8) * 2).stroke()
      pdf.lineWidth(0.45).strokeColor('#b7c5b9').rect(margin + 13, margin + 13, pageWidth - (margin + 13) * 2, pageHeight - (margin + 13) * 2).stroke()
      const corners = [[42, 42, 1, 1], [pageWidth - 42, 42, -1, 1], [42, pageHeight - 42, 1, -1], [pageWidth - 42, pageHeight - 42, -1, -1]]
      pdf.lineWidth(1.5).strokeColor(gold)
      for (const [x, y, dx, dy] of corners) pdf.moveTo(x, y + dy * 17).lineTo(x, y).lineTo(x + dx * 17, y).stroke()
      pdf.font('Helvetica-Bold').fontSize(10).fillColor(gold).text(certificate.nr_code, 0, 51, { width: pageWidth, align: 'center', characterSpacing: 1.5 })
      pdf.font('Helvetica-Bold').fontSize(8).fillColor(muted).text('CERTIFICADO DE CONCLUSÃO', 0, 75, { width: pageWidth, align: 'center', characterSpacing: 2 })
      drawCenteredFit(pdf, title, 55, 94, pageWidth - 110, 23, 15)
      pdf.font('Helvetica').fontSize(12).fillColor(muted).text('Certificamos que', 0, 141, { width: pageWidth, align: 'center' })
      drawCenteredFit(pdf, certificate.employee_name, 54, 163, pageWidth - 108, 32, 20)
      pdf.font('Helvetica').fontSize(10).fillColor(muted).text(`CPF ${certificate.employee_document || 'não informado'}`, 0, 201, { width: pageWidth, align: 'center' })
      pdf.moveTo(pageWidth * 0.32, 221).lineTo(pageWidth * 0.68, 221).lineWidth(0.7).strokeColor('#d8c69f').stroke()
      const period = certificate.course_start_date && certificate.course_end_date ? `${dateLong(certificate.course_start_date)} a ${dateLong(certificate.course_end_date)}` : fullDate
      const paragraph = `concluiu com aproveitamento o treinamento de ${certificate.course_name}, em conformidade com a ${certificate.nr_code}, com carga horária de ${certificate.workload_hours} horas. O curso ocorreu no período de ${period}${site ? `, nas dependências de ${site}` : ''}.`
      pdf.font('Helvetica').fontSize(12).fillColor(ink).text(paragraph, 105, 237, { width: pageWidth - 210, align: 'center', lineGap: 5 })
      pdf.font('Helvetica').fontSize(10).fillColor(muted).text(`Emitido em ${fullDate}${certificate.expires_at ? `  •  Válido até ${dateLong(certificate.expires_at)}` : ''}`, 0, 330, { width: pageWidth, align: 'center' })
      const signatureY = 424
      const signatureWidth = 180
      const signatureGap = 48
      const signatureLeft = (pageWidth - signatureWidth * 2 - signatureGap) / 2
      pdf.moveTo(signatureLeft, signatureY).lineTo(signatureLeft + signatureWidth, signatureY).lineWidth(0.75).strokeColor('#72867a').stroke()
      pdf.moveTo(signatureLeft + signatureWidth + signatureGap, signatureY).lineTo(signatureLeft + signatureWidth * 2 + signatureGap, signatureY).stroke()
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(certificate.instructor_name, signatureLeft, signatureY + 9, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(muted).text('Instrutor(a) responsável', signatureLeft, signatureY + 22, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(company, signatureLeft + signatureWidth + signatureGap, signatureY + 9, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(muted).text('Empresa', signatureLeft + signatureWidth + signatureGap, signatureY + 22, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(gold).text(`${certificate.nr_code}   •   ${certificate.workload_hours} HORAS`, 0, pageHeight - 45, { width: pageWidth, align: 'center', characterSpacing: 1.2 })
    }
    pdf.end()
  })
}

function createSafetyRoutes({ db, auth, requirePermission, audit }) {
  const router = express.Router()
  const permission = (action) => [auth, requirePermission('safety_certificates', action)]
  const canDownloadEmployeeCertificate = (request, response, next) => { const permissions = request.user.permissions || []; if (request.user.role === 'ADMINISTRADOR' || permissions.includes('*.*') || permissions.includes('safety_certificates.export') || permissions.includes('employees.download')) return next(); return response.status(403).json({ error: 'Você não tem permissão para baixar este certificado.' }) }

  router.get('/api/safety/employees', ...permission('view'), async (request, response) => {
    try {
      response.json(await db.all('SELECT id, name, document, job_title, department, email, phone, status FROM employees WHERE company_id = ? ORDER BY CASE status WHEN \'ATIVO\' THEN 0 ELSE 1 END, name', [request.user.company_id]))
    } catch { response.status(500).json({ error: 'Não foi possível carregar os funcionários.' }) }
  })

  router.post('/api/safety/employees', ...permission('create'), async (request, response) => {
    const name = String(request.body?.name || '').trim()
    const document = String(request.body?.document || '').trim()
    if (!name || name.length > 160 || document.length > 20) return response.status(400).json({ error: 'Informe o nome e confira o CPF.' })
    try {
      if (document && await db.get('SELECT id FROM employees WHERE company_id = ? AND document = ?', [request.user.company_id, document])) return response.status(409).json({ error: 'Já existe um funcionário cadastrado com este CPF.' })
      const id = require('crypto').randomUUID()
      await db.run('INSERT INTO employees (id, company_id, name, document, job_title, department, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, request.user.company_id, name, document || null, String(request.body?.job_title || '').trim() || null, String(request.body?.department || '').trim() || null, 'ATIVO'])
      const employee = await db.get('SELECT id, name, document, job_title, department, status FROM employees WHERE id = ? AND company_id = ?', [id, request.user.company_id])
      await audit(request.user, 'CADASTRO_RAPIDO', 'FUNCIONARIOS', id, null, employee)
      response.status(201).json(employee)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível cadastrar o funcionário.' }) }
  })

  router.get('/api/safety/company', ...permission('view'), async (request, response) => {
    try {
      const company = await db.get('SELECT trade_name, legal_name, cnpj, city, state, admission_logo_data_url FROM companies WHERE id = ?', [request.user.company_id])
      if (!company) return response.status(404).json({ error: 'Empresa não encontrada.' })
      response.json(company)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível carregar os dados da empresa.' }) }
  })

  router.get('/api/safety/attendance-lists', ...permission('view'), async (request, response) => {
    try {
      const rows = await db.all('SELECT l.*, (SELECT COUNT(*) FROM safety_attendance_attendees a WHERE a.company_id = l.company_id AND a.attendance_list_id = l.id) AS attendee_count FROM safety_attendance_lists l WHERE l.company_id = ? ORDER BY l.course_start_date DESC, l.created_at DESC', [request.user.company_id])
      response.json(rows)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível carregar as listas de presença.' }) }
  })

  router.post('/api/safety/attendance-lists', ...permission('create'), async (request, response) => {
    const body = request.body || {}
    const courseName = String(body.course_name || '').trim().slice(0, 200)
    const nrCode = String(body.nr_code || '').trim().toUpperCase()
    const startDate = String(body.course_start_date || '')
    const endDate = String(body.course_end_date || '')
    const hours = Number(body.workload_hours)
    const instructor = String(body.instructor_name || '').trim().slice(0, 160)
    const instructor2 = String(body.instructor2_name || '').trim().slice(0, 160)
    const courseType = String(body.course_type || '').trim().slice(0, 80)
    const location = String(body.location || '').trim().slice(0, 200)
    const content = String(body.content || '').trim().slice(0, 10000)
    const employeeIds = [...new Set((Array.isArray(body.employee_ids) ? body.employee_ids : []).map((value) => String(value).trim()).filter(Boolean))]
    if (!courseName || !validDate(startDate) || !validDate(endDate) || startDate > endDate || !Number.isFinite(hours) || hours <= 0 || hours > 1000 || !instructor || !employeeIds.length) return response.status(400).json({ error: 'Informe curso, período, carga horária, instrutor e ao menos um participante.' })
    try {
      const employees = await db.all(`SELECT id, name, document FROM employees WHERE company_id = ? AND status = 'ATIVO' AND id IN (${employeeIds.map(() => '?').join(',')}) ORDER BY name`, [request.user.company_id, ...employeeIds])
      if (employees.length !== employeeIds.length) return response.status(400).json({ error: 'Há participante inativo ou que não pertence a esta empresa.' })
      const listId = require('crypto').randomUUID()
      await db.transaction(async () => {
        await db.run('INSERT INTO safety_attendance_lists (id, company_id, course_name, nr_code, course_start_date, course_end_date, workload_hours, course_type, location, instructor_name, instructor2_name, content, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [listId, request.user.company_id, courseName, nrCode || null, startDate, endDate, hours, courseType || null, location || null, instructor, instructor2 || null, content || null, request.user.id])
        for (const employee of employees) await db.run('INSERT INTO safety_attendance_attendees (id, company_id, attendance_list_id, employee_id, employee_name, employee_document) VALUES (?, ?, ?, ?, ?, ?)', [require('crypto').randomUUID(), request.user.company_id, listId, employee.id, employee.name, employee.document || null])
      })
      const created = await db.get('SELECT l.*, (SELECT COUNT(*) FROM safety_attendance_attendees a WHERE a.company_id = l.company_id AND a.attendance_list_id = l.id) AS attendee_count FROM safety_attendance_lists l WHERE l.id = ? AND l.company_id = ?', [listId, request.user.company_id])
      await audit(request.user, 'CRIAR_LISTA_PRESENCA', 'SEGURANCA', listId, null, { course_name: courseName, nr_code: nrCode || null, attendee_count: employees.length, course_type: courseType || null, location: location || null })
      response.status(201).json(created)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível salvar a lista de presença.' }) }
  })

  router.get('/api/safety/attendance-lists/:id/download', auth, canDownloadEmployeeCertificate, async (request, response) => {
    try {
      const list = await db.get('SELECT l.*, co.trade_name AS company_name, co.legal_name, co.cnpj, co.city, co.state, co.admission_logo_data_url FROM safety_attendance_lists l JOIN companies co ON co.id = l.company_id WHERE l.id = ? AND l.company_id = ?', [request.params.id, request.user.company_id])
      if (!list) return response.status(404).json({ error: 'Lista de presença não encontrada.' })
      const attendees = await db.all('SELECT a.employee_name, a.employee_document, e.job_title FROM safety_attendance_attendees a LEFT JOIN employees e ON e.id = a.employee_id AND e.company_id = a.company_id WHERE a.attendance_list_id = ? AND a.company_id = ? ORDER BY a.employee_name', [list.id, request.user.company_id])
      const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 34, bufferPages: true })
      response.setHeader('Content-Type', 'application/pdf')
      response.setHeader('Content-Disposition', `attachment; filename="lista-presenca-${list.id}.pdf"`)
      pdf.pipe(response)
      const pageWidth = pdf.page.width
      const pageHeight = pdf.page.height
      const left = 39
      const right = pageWidth - 39
      const width = right - left
      const ink = '#1d3a54'
      const accent = '#c9820f'
      const warm = '#fcfaf4'
      const muted = '#7a7264'
      const logoMatch = String(list.admission_logo_data_url || '').match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/)
      const logoBuffer = logoMatch ? Buffer.from(logoMatch[2], 'base64') : null
      const shortDate = (value) => { const [year, month, day] = String(value || '').slice(0, 10).split('-'); return `${day}/${month}/${year}` }
      const frame = () => {
        pdf.save().rect(14, 14, pageWidth - 28, pageHeight - 28).lineWidth(2).strokeColor(ink).stroke()
        pdf.rect(20, 20, pageWidth - 40, pageHeight - 40).lineWidth(0.8).strokeColor(accent).stroke().restore()
      }
      const header = (continuation = false) => {
        frame()
        if (logoBuffer) { try { pdf.image(logoBuffer, left, 30, { fit: [125, 43] }) } catch { pdf.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(list.company_name || list.legal_name, left, 43, { width: 130 }) } }
        else pdf.font('Helvetica-Bold').fontSize(11).fillColor(ink).text(list.company_name || list.legal_name, left, 42, { width: 130 })
        pdf.font('Helvetica-Bold').fontSize(20).fillColor(ink).text(continuation ? 'LISTA DE PRESENÇA · CONTINUAÇÃO' : 'LISTA DE PRESENÇA', left + 135, 36, { width: width - 270, align: 'center' })
        pdf.font('Helvetica-Bold').fontSize(11).fillColor('#a66a06').text(list.nr_code || 'TREINAMENTO', right - 125, 44, { width: 125, align: 'right' })
        let y = 91
        if (!continuation) {
          pdf.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(list.company_name || list.legal_name, left, y, { width, align: 'center' })
          pdf.font('Helvetica').fontSize(8).fillColor(muted).text(`CNPJ: ${list.cnpj || 'não informado'}`, left, y + 14, { width, align: 'center' })
          y += 33
          pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text('Treinamento:', left, y, { continued: true })
          pdf.font('Helvetica').text(` ${list.course_name}`, { continued: false })
          y += 15
          pdf.font('Helvetica').fontSize(8.5).fillColor(ink).text(`Data: ${shortDate(list.course_start_date)}${list.course_end_date !== list.course_start_date ? ` a ${shortDate(list.course_end_date)}` : ''}     Carga horária: ${list.workload_hours} h`, left, y, { width, align: 'center' })
          y += 13
          pdf.text(`Tipo: ${list.course_type || '—'}     Local: ${list.location || '—'}`, left, y, { width, align: 'center' })
          y += 13
          pdf.text(`Instrutor(es): ${[list.instructor_name, list.instructor2_name].filter(Boolean).join(' / ')}`, left, y, { width, align: 'center' })
          y += 18
        } else {
          pdf.font('Helvetica').fontSize(8).fillColor(muted).text(`${list.course_name} · ${shortDate(list.course_start_date)} · ${list.company_name || list.legal_name}`, left, y, { width, align: 'center' })
          y += 21
        }
        const cols = [width * .055, width * .27, width * .16, width * .18, width * .335]
        const labels = ['Nº', 'Nome completo', 'CPF', 'Função', 'Assinatura']
        pdf.rect(left, y, width, 22).fill(warm)
        let x = left
        pdf.font('Helvetica-Bold').fontSize(8).fillColor(ink)
        labels.forEach((label, i) => { pdf.text(label, x + 5, y + 7, { width: cols[i] - 10 }); x += cols[i] })
        pdf.strokeColor('#c9c0a9').lineWidth(.5).rect(left, y, width, 22).stroke()
        x = left
        cols.slice(0, -1).forEach((col) => { x += col; pdf.moveTo(x, y).lineTo(x, y + 22).stroke() })
        return { y: y + 22, cols }
      }
      let { y, cols } = header()
      attendees.forEach((attendee, index) => {
        const rowHeight = 39
        if (y + rowHeight > pageHeight - 38) { pdf.addPage({ size: 'A4', layout: 'landscape', margin: 34 }); ({ y, cols } = header(true)) }
        const values = [String(index + 1), attendee.employee_name || '—', attendee.employee_document || '—', attendee.job_title || '—']
        let x = left
        values.forEach((value, column) => { pdf.font(column === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(ink).text(value, x + 5, y + 8, { width: cols[column] - 10, height: 22, ellipsis: true }); x += cols[column] })
        pdf.strokeColor('#c9c0a9').lineWidth(.5).rect(left, y, width, rowHeight).stroke()
        x = left
        cols.slice(0, -1).forEach((col) => { x += col; pdf.moveTo(x, y).lineTo(x, y + rowHeight).stroke() })
        y += rowHeight
      })
      pdf.addPage({ size: 'A4', layout: 'landscape', margin: 34 })
      frame()
      if (logoBuffer) { try { pdf.image(logoBuffer, left, 34, { fit: [125, 43] }) } catch {} }
      else pdf.font('Helvetica-Bold').fontSize(11).fillColor(ink).text(list.company_name || list.legal_name, left, 44, { width: 140 })
      pdf.font('Helvetica-Bold').fontSize(19).fillColor(ink).text('CONTEÚDO PROGRAMÁTICO', left + 120, 39, { width: width - 240, align: 'center' })
      pdf.font('Helvetica-Bold').fontSize(10).fillColor('#a66a06').text(list.nr_code || 'TREINAMENTO', right - 125, 44, { width: 125, align: 'right' })
      pdf.moveTo(left, 88).lineTo(right, 88).strokeColor(accent).lineWidth(1).stroke()
      pdf.font('Helvetica-Bold').fontSize(13).fillColor(ink).text(list.course_name, left, 110, { width, align: 'center' })
      const content = String(list.content || '').trim() || 'Conteúdo programático não informado.'
      pdf.font('Helvetica').fontSize(11).fillColor(ink).text(content, left + 10, 150, { width: width - 20, height: 260, columns: 2, columnGap: 26, lineGap: 4 })
      const signatureY = pageHeight - 105
      const signatureWidth = width * .4
      const signatureGap = width * .08
      const signatureStart = left + (width - (signatureWidth * 2 + signatureGap)) / 2
      ;[[list.instructor_name, 'Instrutor(a) responsável'], [list.company_name || list.legal_name, `Empresa · CNPJ ${list.cnpj || 'não informado'}`]].forEach(([name, label], index) => {
        const x = signatureStart + index * (signatureWidth + signatureGap)
        pdf.moveTo(x, signatureY).lineTo(x + signatureWidth, signatureY).strokeColor(ink).lineWidth(.7).stroke()
        pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(name, x, signatureY + 8, { width: signatureWidth, align: 'center' })
        pdf.font('Helvetica').fontSize(8).fillColor(muted).text(label, x, signatureY + 22, { width: signatureWidth, align: 'center' })
      })
      pdf.end()
    } catch (error) { console.error(error); if (!response.headersSent) response.status(500).json({ error: 'Não foi possível gerar a lista de presença.' }) }
  })

  router.get('/api/safety/certificates', ...permission('view'), async (request, response) => {
    try {
      const rows = await db.all('SELECT c.*, e.name AS employee_name, e.document AS employee_document FROM safety_certificates c JOIN employees e ON e.id = c.employee_id AND e.company_id = c.company_id WHERE c.company_id = ? ORDER BY c.issue_date DESC, c.created_at DESC', [request.user.company_id])
      response.json(rows)
    } catch { response.status(500).json({ error: 'Não foi possível carregar os certificados.' }) }
  })

  router.post('/api/safety/certificates', ...permission('create'), async (request, response) => {
    const employeeId = String(request.body?.employee_id || '')
    const fallbackIssueDate = String(request.body?.issue_date || '')
    const fallbackExpiresAt = request.body?.expires_at ? String(request.body.expires_at) : null
    const technicalEmployee = await db.get("SELECT name FROM employees WHERE company_id = ? AND status = 'ATIVO' AND LOWER(COALESCE(job_title, '')) LIKE '%seguran%' ORDER BY CASE WHEN user_id = ? THEN 0 ELSE 1 END, name LIMIT 1", [request.user.company_id, request.user.id])
    const instructorName = String(technicalEmployee?.name || request.user.name || '').trim().slice(0, 160)
    const certificates = Array.isArray(request.body?.certificates) ? request.body.certificates : []
    if (!employeeId || !instructorName || !certificates.length || certificates.length > nrCatalog.length) return response.status(400).json({ error: 'Confira o funcionário e as NRs selecionadas.' })
    const employee = await db.get('SELECT id, name, document FROM employees WHERE id = ? AND company_id = ?', [employeeId, request.user.company_id])
    if (!employee) return response.status(404).json({ error: 'Funcionário não encontrado nesta empresa.' })
    const unique = new Set()
    const items = []
    for (const item of certificates) {
      const nrCode = String(item?.nr_code || '').toUpperCase()
      const courseName = catalog.get(nrCode)
      const hours = Number(item?.workload_hours)
      const courseStartDate = String(item?.course_start_date || fallbackIssueDate)
      const courseEndDate = String(item?.course_end_date || fallbackIssueDate)
      const issueDate = String(item?.issue_date || fallbackIssueDate || courseEndDate)
      const expiresAt = item?.expires_at ? String(item.expires_at) : fallbackExpiresAt
      if (!courseName || unique.has(nrCode) || !validDate(courseStartDate) || !validDate(courseEndDate) || courseStartDate > courseEndDate || !validDate(issueDate) || issueDate < courseEndDate || (expiresAt && (!validDate(expiresAt) || expiresAt < issueDate)) || !Number.isFinite(hours) || hours <= 0 || hours > 1000) return response.status(400).json({ error: 'Confira o período, a emissão, a validade e a carga horária de cada certificado.' })
      unique.add(nrCode)
      items.push({ nrCode, courseName, hours, courseStartDate, courseEndDate, issueDate, expiresAt })
    }
    try {
      const company = await db.get('SELECT trade_name AS company_name, legal_name, address, address_number, district, city, state FROM companies WHERE id = ?', [request.user.company_id])
      if (!company) return response.status(404).json({ error: 'Empresa não encontrada.' })
      const generated = items.map((item) => ({ ...item, nr_code: item.nrCode, course_name: item.courseName, workload_hours: item.hours, course_start_date: item.courseStartDate, course_end_date: item.courseEndDate, issue_date: item.issueDate, expires_at: item.expiresAt, employee_name: employee.name, employee_document: employee.document, instructor_name: instructorName, ...company }))
      const pdf = await buildCertificatePdf(generated)
      const safeEmployeeName = employee.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
      response.setHeader('Content-Type', 'application/pdf')
      response.setHeader('Content-Disposition', `attachment; filename="certificados-${safeEmployeeName}.pdf"`)
      response.setHeader('Cache-Control', 'private, no-store')
      response.send(pdf)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível emitir os certificados.' }) }
  })

  router.get('/api/safety/certificates/:id/download', auth, canDownloadEmployeeCertificate, async (request, response) => {
    try {
      const certificate = await db.get('SELECT c.*, e.name AS employee_name, e.document AS employee_document, co.trade_name AS company_name, co.legal_name, co.address, co.address_number, co.district, co.city, co.state FROM safety_certificates c JOIN employees e ON e.id = c.employee_id AND e.company_id = c.company_id JOIN companies co ON co.id = c.company_id WHERE c.id = ? AND c.company_id = ?', [request.params.id, request.user.company_id])
      if (!certificate) return response.status(404).json({ error: 'Certificado não encontrado.' })
      const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, autoFirstPage: false })
      const chunks = []
      pdf.on('data', (chunk) => chunks.push(chunk))
      pdf.on('end', () => {
        response.setHeader('Content-Type', 'application/pdf')
        response.setHeader('Content-Disposition', `attachment; filename="certificado-${certificate.nr_code.toLowerCase()}-${certificate.id}.pdf"`)
        response.setHeader('Cache-Control', 'private, no-store')
        response.send(Buffer.concat(chunks))
      })
      pdf.addPage({ size: 'A4', layout: 'landscape', margin: 0 })
      const pageWidth = pdf.page.width
      const pageHeight = pdf.page.height
      const forest = '#285b49'
      const gold = '#b47b25'
      const ink = '#18342d'
      const muted = '#64766d'
      const company = certificate.company_name || certificate.legal_name
      const fullDate = dateLong(certificate.issue_date)
      const site = companySite(certificate)
      const title = certificate.nr_code === 'NR-33' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-33' : certificate.nr_code === 'NR-35' ? 'CERTIFICADO DE CAPACITAÇÃO — NR-35' : 'CERTIFICADO DE TREINAMENTO'
      const margin = 24
      pdf.rect(0, 0, pageWidth, pageHeight).fill('#fcfaf4')
      pdf.lineWidth(2.3).strokeColor(forest).rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2).stroke()
      pdf.lineWidth(0.8).strokeColor(gold).rect(margin + 8, margin + 8, pageWidth - (margin + 8) * 2, pageHeight - (margin + 8) * 2).stroke()
      pdf.lineWidth(0.45).strokeColor('#b7c5b9').rect(margin + 13, margin + 13, pageWidth - (margin + 13) * 2, pageHeight - (margin + 13) * 2).stroke()
      // Small gold corner rules echo the framed paper certificate in the reference.
      const corners = [[42, 42, 1, 1], [pageWidth - 42, 42, -1, 1], [42, pageHeight - 42, 1, -1], [pageWidth - 42, pageHeight - 42, -1, -1]]
      pdf.lineWidth(1.5).strokeColor(gold)
      for (const [x, y, dx, dy] of corners) pdf.moveTo(x, y + dy * 17).lineTo(x, y).lineTo(x + dx * 17, y).stroke()
      pdf.font('Helvetica-Bold').fontSize(10).fillColor(gold).text(certificate.nr_code, 0, 51, { width: pageWidth, align: 'center', characterSpacing: 1.5 })
      pdf.font('Helvetica-Bold').fontSize(8).fillColor(muted).text('CERTIFICADO DE CONCLUSÃO', 0, 75, { width: pageWidth, align: 'center', characterSpacing: 2 })
      drawCenteredFit(pdf, title, 55, 94, pageWidth - 110, 23, 15)
      pdf.font('Helvetica').fontSize(12).fillColor(muted).text('Certificamos que', 0, 141, { width: pageWidth, align: 'center' })
      drawCenteredFit(pdf, certificate.employee_name, 54, 163, pageWidth - 108, 32, 20)
      pdf.font('Helvetica').fontSize(10).fillColor(muted).text(`CPF ${certificate.employee_document || 'não informado'}`, 0, 201, { width: pageWidth, align: 'center' })
      pdf.moveTo(pageWidth * 0.32, 221).lineTo(pageWidth * 0.68, 221).lineWidth(0.7).strokeColor('#d8c69f').stroke()
      const period = certificate.course_start_date && certificate.course_end_date ? `${dateLong(certificate.course_start_date)} a ${dateLong(certificate.course_end_date)}` : fullDate
      const paragraph = `concluiu com aproveitamento o treinamento de ${certificate.course_name}, em conformidade com a ${certificate.nr_code}, com carga horária de ${certificate.workload_hours} horas. O curso ocorreu no período de ${period}${site ? `, nas dependências de ${site}` : ''}.`
      pdf.font('Helvetica').fontSize(12).fillColor(ink).text(paragraph, 105, 237, { width: pageWidth - 210, align: 'center', lineGap: 5 })
      pdf.font('Helvetica').fontSize(10).fillColor(muted).text(`Emitido em ${fullDate}${certificate.expires_at ? `  •  Válido até ${dateLong(certificate.expires_at)}` : ''}`, 0, 330, { width: pageWidth, align: 'center' })
      const signatureY = 424
      const signatureWidth = 180
      const signatureGap = 48
      const signatureLeft = (pageWidth - signatureWidth * 2 - signatureGap) / 2
      pdf.moveTo(signatureLeft, signatureY).lineTo(signatureLeft + signatureWidth, signatureY).lineWidth(0.75).strokeColor('#72867a').stroke()
      pdf.moveTo(signatureLeft + signatureWidth + signatureGap, signatureY).lineTo(signatureLeft + signatureWidth * 2 + signatureGap, signatureY).stroke()
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(certificate.instructor_name, signatureLeft, signatureY + 9, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(muted).text('Instrutor(a) responsável', signatureLeft, signatureY + 22, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(ink).text(company, signatureLeft + signatureWidth + signatureGap, signatureY + 9, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(muted).text('Empresa', signatureLeft + signatureWidth + signatureGap, signatureY + 22, { width: signatureWidth, align: 'center' })
      pdf.font('Helvetica').fontSize(8).fillColor(gold).text(`${certificate.nr_code}   •   ${certificate.workload_hours} HORAS`, 0, pageHeight - 45, { width: pageWidth, align: 'center', characterSpacing: 1.2 })
      pdf.end()
    } catch (error) { console.error(error); if (!response.headersSent) response.status(500).json({ error: 'Não foi possível gerar o arquivo do certificado.' }) }
  })

  return router
}

module.exports = { createSafetyRoutes, nrCatalog }
