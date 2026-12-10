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
function companySite(company) { const address = [company.address, company.address_number, company.district].filter(Boolean).join(', '); const city = [company.city, company.state].filter(Boolean).join('/'); const detail = [address, city].filter(Boolean).join(' - '); return detail ? `${company.trade_name} - ${detail}` : company.trade_name }
function drawCenteredFit(pdf, value, x, y, width, maxSize = 15, minSize = 9) { let size = maxSize; pdf.font('Helvetica-Bold'); while (size > minSize && pdf.widthOfString(value, { size }) > width - 8) size -= 0.5; pdf.fontSize(size).text(value, x, y, { width, align: 'center', lineBreak: false }) }
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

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
    const employeeIds = [...new Set((Array.isArray(body.employee_ids) ? body.employee_ids : []).map((value) => String(value).trim()).filter(Boolean))]
    if (!courseName || !validDate(startDate) || !validDate(endDate) || startDate > endDate || !Number.isFinite(hours) || hours <= 0 || hours > 1000 || !instructor || !employeeIds.length) return response.status(400).json({ error: 'Informe curso, período, carga horária, instrutor e ao menos um participante.' })
    try {
      const employees = await db.all(`SELECT id, name, document FROM employees WHERE company_id = ? AND status = 'ATIVO' AND id IN (${employeeIds.map(() => '?').join(',')}) ORDER BY name`, [request.user.company_id, ...employeeIds])
      if (employees.length !== employeeIds.length) return response.status(400).json({ error: 'Há participante inativo ou que não pertence a esta empresa.' })
      const listId = require('crypto').randomUUID()
      await db.transaction(async () => {
        await db.run('INSERT INTO safety_attendance_lists (id, company_id, course_name, nr_code, course_start_date, course_end_date, workload_hours, instructor_name, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [listId, request.user.company_id, courseName, nrCode || null, startDate, endDate, hours, instructor, request.user.id])
        for (const employee of employees) await db.run('INSERT INTO safety_attendance_attendees (id, company_id, attendance_list_id, employee_id, employee_name, employee_document) VALUES (?, ?, ?, ?, ?, ?)', [require('crypto').randomUUID(), request.user.company_id, listId, employee.id, employee.name, employee.document || null])
      })
      const created = await db.get('SELECT l.*, (SELECT COUNT(*) FROM safety_attendance_attendees a WHERE a.company_id = l.company_id AND a.attendance_list_id = l.id) AS attendee_count FROM safety_attendance_lists l WHERE l.id = ? AND l.company_id = ?', [listId, request.user.company_id])
      await audit(request.user, 'CRIAR_LISTA_PRESENCA', 'SEGURANCA', listId, null, { course_name: courseName, nr_code: nrCode || null, attendee_count: employees.length })
      response.status(201).json(created)
    } catch (error) { console.error(error); response.status(500).json({ error: 'Não foi possível salvar a lista de presença.' }) }
  })

  router.get('/api/safety/attendance-lists/:id/download', auth, canDownloadEmployeeCertificate, async (request, response) => {
    try {
      const list = await db.get('SELECT l.*, co.trade_name AS company_name, co.legal_name, co.city, co.state FROM safety_attendance_lists l JOIN companies co ON co.id = l.company_id WHERE l.id = ? AND l.company_id = ?', [request.params.id, request.user.company_id])
      if (!list) return response.status(404).json({ error: 'Lista de presença não encontrada.' })
      const attendees = await db.all('SELECT employee_name, employee_document FROM safety_attendance_attendees WHERE attendance_list_id = ? AND company_id = ? ORDER BY employee_name', [list.id, request.user.company_id])
      const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 38 })
      response.setHeader('Content-Type', 'application/pdf')
      response.setHeader('Content-Disposition', `attachment; filename="lista-presenca-${list.id}.pdf"`)
      pdf.pipe(response)
      const pageWidth = pdf.page.width - pdf.page.margins.left - pdf.page.margins.right
      pdf.font('Helvetica-Bold').fontSize(17).text('LISTA DE PRESENÇA', { align: 'center' })
      pdf.moveDown(0.35).font('Helvetica-Bold').fontSize(12).text(list.course_name, { align: 'center' })
      pdf.moveDown(0.35).font('Helvetica').fontSize(9).text(`${list.nr_code ? `${list.nr_code} · ` : ''}${list.workload_hours} horas · Período: ${dateLong(list.course_start_date)} a ${dateLong(list.course_end_date)}`, { align: 'center' })
      pdf.moveDown(0.25).text(`Instrutor: ${list.instructor_name}    Empresa: ${list.company_name || list.legal_name}${list.city ? `    Local: ${list.city}${list.state ? `/${list.state}` : ''}` : ''}`, { align: 'center' })
      let y = pdf.y + 18
      const columns = [pageWidth * 0.06, pageWidth * 0.44, pageWidth * 0.17, pageWidth * 0.33]
      const headers = ['Nº', 'Participante', 'CPF', 'Assinatura']
      const drawHeader = () => { let x = pdf.page.margins.left; pdf.rect(x, y, pageWidth, 24).fill('#eaf1f4'); pdf.fillColor('#183f53').font('Helvetica-Bold').fontSize(9); headers.forEach((header, index) => { pdf.text(header, x + 6, y + 8, { width: columns[index] - 12 }); x += columns[index] }); y += 24 }
      drawHeader()
      attendees.forEach((attendee, index) => {
        if (y > pdf.page.height - 55) { pdf.addPage(); y = pdf.page.margins.top; drawHeader() }
        let x = pdf.page.margins.left
        const values = [String(index + 1), attendee.employee_name, attendee.employee_document || '—', '']
        pdf.strokeColor('#d9e2e7').lineWidth(0.5).moveTo(x, y + 34).lineTo(x + pageWidth, y + 34).stroke()
        values.forEach((value, column) => { pdf.fillColor('#334b57').font(column === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).text(value, x + 6, y + 10, { width: columns[column] - 12, height: 16, ellipsis: true }); x += columns[column] })
        y += 35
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
    const instructorRegistration = null
    const certificates = Array.isArray(request.body?.certificates) ? request.body.certificates : []
    if (!employeeId || !instructorName || !certificates.length || certificates.length > nrCatalog.length) return response.status(400).json({ error: 'Confira o funcionário e as NRs selecionadas.' })
    const employee = await db.get('SELECT id, name FROM employees WHERE id = ? AND company_id = ?', [employeeId, request.user.company_id])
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
      items.push({ nrCode, courseName, hours, courseStartDate, courseEndDate, issueDate, expiresAt, content: courseName })
    }
    try {
      const created = []
      await db.transaction(async () => {
        let certificateFolder = await db.get('SELECT id FROM employee_document_folders WHERE employee_id = ? AND company_id = ? AND name = ? AND parent_id IS NULL', [employee.id, request.user.company_id, 'Certificados'])
        if (!certificateFolder) { const folderId = require('crypto').randomUUID(); await db.run('INSERT INTO employee_document_folders (id, company_id, employee_id, parent_id, name, created_by) VALUES (?, ?, ?, NULL, ?, ?)', [folderId, request.user.company_id, employee.id, 'Certificados', request.user.id]); certificateFolder = { id: folderId } }
        for (const item of items) {
          const id = require('crypto').randomUUID()
          await db.run('INSERT INTO safety_certificates (id, company_id, employee_id, nr_code, course_name, workload_hours, course_start_date, course_end_date, issue_date, expires_at, instructor_name, instructor_registration, content, issued_by, folder_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [id, request.user.company_id, employee.id, item.nrCode, item.courseName, item.hours, item.courseStartDate, item.courseEndDate, item.issueDate, item.expiresAt, instructorName, instructorRegistration, item.content, request.user.id, certificateFolder.id])
          created.push(await db.get('SELECT c.*, e.name AS employee_name, e.document AS employee_document FROM safety_certificates c JOIN employees e ON e.id = c.employee_id AND e.company_id = c.company_id WHERE c.id = ? AND c.company_id = ?', [id, request.user.company_id]))
        }
      })
      await audit(request.user, 'EMITIR_CERTIFICADOS', 'SEGURANCA', employee.id, null, { certificates: created.map(({ id, nr_code }) => ({ id, nr_code })) })
      response.status(201).json(created)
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
