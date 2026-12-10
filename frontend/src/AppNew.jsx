import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import {
  ArrowRight, BarChart3, Bell, Bot, CalendarDays, Check, ChevronDown, CircleHelp, FolderPlus,
  ClipboardList, CreditCard, Factory, FileText, Handshake, LayoutDashboard, Layers3,
  LogOut, Menu, Package, Plus, ReceiptText, Search, Settings2, ShieldCheck, ShoppingCart, Truck,
  Users, UsersRound, WalletCards, Warehouse, Wrench, X,
} from 'lucide-react'
import './AppNew.css'
import { FinancePage } from './FinancePage'
import { canAccess } from './permissions'
import { puter } from '@heyputer/puter.js'
import { AdminPage } from './AdminPage'
import { InternalRequestsPage } from './InternalRequestsPage'
import { ProjectsPage } from './ProjectsPage'
import { WorkDiaryPage } from './WorkDiaryPage'
import { EmployeesPage } from './EmployeesPage'
import { SafetyPage } from './SafetyPage'
import { TeamsPage } from './TeamsPage'
import { SubscriptionPage } from './SubscriptionPage'
import { CheckoutSuccessPage } from './CheckoutSuccessPage'
import { API_URL } from './apiConfig'
import { isValidCnpj, normalizeCnpj, useBusinessAutofill } from './businessLookups'
import { AdmissionDocumentChoices, fileAsDataUrl } from './admissionDocuments.jsx'
import ClientPortal from './ClientPortal.jsx'
import LegalPages, { legalPageHref, LegalLinks } from './LegalPages.jsx'

const BRAZIL_STATES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']
const LOGO_URL = `${import.meta.env.BASE_URL}logo_sem_fundo.png`

const menuGroups = [
  { title: 'INÍCIO', items: [{ label: 'Visão geral', icon: LayoutDashboard }] },
  { title: 'OBRAS E OPERAÇÃO', items: [
    { label: 'Projetos e obras', icon: Factory }, { label: 'Diário de Obra', icon: ClipboardList },
    { label: 'Equipes', icon: UsersRound }, { label: 'Tarefas', icon: ClipboardList },
    { label: 'Agenda de campo', icon: CalendarDays }, { label: 'Equipamentos', icon: Wrench },
  ] },
  { title: 'PESSOAS', items: [{ label: 'Funcionários', icon: UsersRound }, { label: 'Segurança do Trabalho', icon: ShieldCheck }] },
  { title: 'SUPRIMENTOS', items: [
    { label: 'Estoque', icon: Package }, { label: 'Compras', icon: ShoppingCart },
    { label: 'Fornecedores', icon: UsersRound },
  ] },
  { title: 'COMERCIAL', items: [
    { label: 'Leads e CRM', icon: Handshake }, { label: 'Clientes', icon: Users }, { label: 'Portal do cliente', icon: ShieldCheck },
    { label: 'Orçamentos e propostas', icon: ReceiptText }, { label: 'Contratos', icon: FileText },
  ] },
  { title: 'FINANCEIRO', items: [{ label: 'Financeiro', icon: WalletCards }] },
  { title: 'GESTÃO E ANÁLISE', items: [
    { label: 'Documentos', icon: FileText }, { label: 'Relatórios', icon: BarChart3 },
    { label: 'Nexora AI', icon: Bot },
  ] },
]
const financeMenuItems = [['visao', 'Painel financeiro'], ['dre', 'DRE gerencial'], ['pagar', 'Contas a pagar'], ['receber', 'Contas a receber'], ['baixas', 'Baixas'], ['conciliacao', 'Conciliação'], ['relatorios', 'Relatórios']]
const iconComponents = { Factory, Truck, Warehouse, ClipboardList, LayoutDashboard, Package, CalendarDays, Users, UsersRound, Wrench, Handshake, ReceiptText, FileText, ShoppingCart, WalletCards, BarChart3, Bot, Bell }
const rowsFrom = (result) => {
  if (Array.isArray(result)) return result
  if (!result) return []
  if (Array.isArray(result.data)) return result.data
  if (Array.isArray(result.items)) return result.items
  return []
}
const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds))
async function fetchAuthResponse(url, body) {
  let response
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      break
    } catch (error) {
      if (attempt === 2) throw new Error('Não foi possível conectar ao servidor da Nexora. Verifique sua conexão e tente novamente.')
      await wait(700 * (attempt + 1))
    }
  }

  const contentType = response.headers.get('content-type') || ''
  let result

  try {
    if (!contentType.includes('application/json')) {
      const text = await response.text()
      console.error('Backend response is not JSON:', { status: response.status, contentType, text })

      if (!response.ok) {
        throw new Error(`Erro do servidor (${response.status}). Tente novamente em instantes.`)
      }
      throw new Error('O servidor da Nexora está temporariamente indisponível. Tente novamente em instantes.')
    }

    result = await response.json().catch(() => null)
    if (!result || typeof result !== 'object') {
      throw new Error('O servidor da Nexora respondeu de forma inesperada. Tente novamente.')
    }

    if (!response.ok && result.error) {
      throw new Error(result.error)
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('O servidor da Nexora respondeu de forma inesperada. Tente novamente.')
    }
    throw error
  }

  return { response, result }
}
let visualPageApi = {}

function AppNew() {
  const prefersReducedMotion = useReducedMotion()
  const [session, setSession] = useState(() => JSON.parse(localStorage.getItem('nexora-session') || 'null'))
  const [showClientPortal, setShowClientPortal] = useState(() => Boolean(localStorage.getItem('nexora-client-portal-session')))
  // Habilite pelo workflow do GitHub Pages quando o plano e o Checkout estiverem configurados.
  const billingUiEnabled = import.meta.env.VITE_ENABLE_SUBSCRIPTION_GATE === 'true'
  const [billingGate, setBillingGate] = useState({ token: null, loading: false, active: false, error: '' })
  const [authView, setAuthView] = useState('login')
  const [showAuth, setShowAuth] = useState(false)
  const [showPlans, setShowPlans] = useState(false)
  const [stripeCheckoutAfterAuth, setStripeCheckoutAfterAuth] = useState(false)
  const [authError, setAuthError] = useState('')
  const [authInfo, setAuthInfo] = useState('')
  const [activeMenu, setActiveMenu] = useState('Visão geral')
  const [financeTab, setFinanceTab] = useState('visao')
  const [financeMenuExpanded, setFinanceMenuExpanded] = useState(false)
  const [expandedNavGroups, setExpandedNavGroups] = useState({})
  const [aiDraft, setAiDraft] = useState('')
  const [aiMessages, setAiMessages] = useState([])
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [query, setQuery] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showProjectModal, setShowProjectModal] = useState(false)
  const [editingProject, setEditingProject] = useState(null)
  const [showSupplyModal, setShowSupplyModal] = useState(false)
  const [showPurchaseRequestModal, setShowPurchaseRequestModal] = useState(false)
  const [toast, setToast] = useState('')
  const [subscriptionNotice, setSubscriptionNotice] = useState('')
  const [projects, setProjects] = useState([])
  const [supplies, setSupplies] = useState([])
  const [dataError, setDataError] = useState('')
  const [dataLoading, setDataLoading] = useState(false)
  const [dataRefresh, setDataRefresh] = useState(0)
  const [suppliers, setSuppliers] = useState([])
  const [clients, setClients] = useState([])
  const [projectPagination, setProjectPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [clientPagination, setClientPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [supplierPagination, setSupplierPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 0 })
  const [stockPagination, setStockPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [purchasePagination, setPurchasePagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [quotationPagination, setQuotationPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [payablePagination, setPayablePagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [receivablePagination, setReceivablePagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [equipmentPagination, setEquipmentPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [maintenancePagination, setMaintenancePagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [agendaPagination, setAgendaPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [documentPagination, setDocumentPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [purchaseRequests, setPurchaseRequests] = useState([])
  const [quotations, setQuotations] = useState([])
  const [payables, setPayables] = useState([])
  const [receivables, setReceivables] = useState([])
  const [equipments, setEquipments] = useState([])
  const [maintenances, setMaintenances] = useState([])
  const [activities, setActivities] = useState([])
  const [documents, setDocuments] = useState([])
  const [dashboardData, setDashboardData] = useState(null)

  useEffect(() => {
    const originalFetch = window.fetch
    if (!originalFetch) return undefined
    let mounted = true
    const apiBase = new URL(API_URL, window.location.href)
    const apiPath = apiBase.pathname.replace(/\/+$/, '') || '/'
    const subscriptionAwareFetch = async (...args) => {
      const response = await originalFetch.apply(window, args)
      if (response.status === 402) {
        try {
          const input = args[0]
          const requestUrl = typeof input === 'string' ? input : input?.url || input?.href
          if (requestUrl) {
            const url = new URL(requestUrl, window.location.href)
            const isApiRequest = url.origin === apiBase.origin && (url.pathname === apiPath || url.pathname.startsWith(`${apiPath}/`))
            if (mounted && isApiRequest) {
              const result = await response.clone().json().catch(() => null)
              if (result?.code === 'SUBSCRIPTION_REQUIRED') setSubscriptionNotice(result.error || 'A assinatura mensal está atrasada ou inativa. Regularize o pagamento para voltar a salvar alterações.')
            }
          }
        } catch { /* A resposta original continua disponível para o fluxo que iniciou a solicitação. */ }
      }
      return response
    }
    window.fetch = subscriptionAwareFetch
    return () => {
      mounted = false
      if (window.fetch === subscriptionAwareFetch) window.fetch = originalFetch
    }
  }, [])

  useEffect(() => {
    if (!session?.token || !billingUiEnabled) return undefined
    let current = true
    let retryTimer
    let attempts = 0
    const returnedFromCheckout = new URLSearchParams(window.location.search).get('checkout') === 'success'
    const checkSubscription = async () => {
      try {
        const response = await fetch(`${API_URL}/subscription`, { headers: { Authorization: `Bearer ${session.token}` } })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Não foi possível verificar a assinatura da empresa.')
        if (!current) return
        const active = result.billing_exempt === true || result.subscription?.status === 'ATIVA'
        if (active) window.history.replaceState(null, '', window.location.pathname)
        setBillingGate({ token: session.token, loading: false, active, error: '' })
        if (!active && returnedFromCheckout && attempts < 10) {
          attempts += 1
          retryTimer = window.setTimeout(checkSubscription, 1500)
        }
      } catch (error) {
        if (!current) return
        if (returnedFromCheckout && attempts < 10) {
          attempts += 1
          retryTimer = window.setTimeout(checkSubscription, 1500)
        } else setBillingGate({ token: session.token, loading: false, active: false, error: error.message || 'Não foi possível verificar a assinatura.' })
      }
    }
    void checkSubscription()
    return () => { current = false; window.clearTimeout(retryTimer) }
  }, [session?.token, billingUiEnabled])

  useEffect(() => {
    if (!stripeCheckoutAfterAuth || !session?.token) return undefined
    let current = true
    setActiveMenu('Assinaturas')
    fetch(`${API_URL}/subscription/stripe-checkout`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => {
        const contentType = response.headers.get('content-type') || ''
        const result = contentType.includes('application/json') ? await response.json() : {}
        if (!response.ok) throw new Error(result.error || 'Não foi possível iniciar o Checkout da Stripe.')
        if (!result.url) throw new Error('A Stripe não retornou o endereço do Checkout.')
        return result.url
      })
      .then((url) => { if (current) { setStripeCheckoutAfterAuth(false); window.location.assign(url) } })
      .catch((error) => { if (current) { setStripeCheckoutAfterAuth(false); setToast(error.message || 'Não foi possível iniciar o Checkout da Stripe.') } })
    return () => { current = false }
  }, [stripeCheckoutAfterAuth, session?.token])

  useEffect(() => {
    if (!session?.token || (billingUiEnabled && (billingGate.token !== session.token || billingGate.loading || !billingGate.active))) return undefined
    let current = true
    setDataLoading(true)
    const headers = { Authorization: `Bearer ${session.token}` }
    const fetchJson = (url, options = {}) => Promise.resolve(fetch(url, options)).then(async (response) => {
      if (!response) return []
      if (!response.ok) {
        const error = new Error('request failed')
        error.status = response.status
        throw error
      }
      try {
        return await response.json()
      } catch {
        return []
      }
    })

    const requests = [
      canAccess(session, 'dashboard', 'view') ? fetchJson(`${API_URL}/dashboard/overview`, { headers }) : Promise.resolve(null),
      canAccess(session, 'projects', 'view') ? fetchJson(`${API_URL}/projects?page=1&pageSize=20`, { headers }) : Promise.resolve([]),
    ]

    Promise.all(requests).then(([dashboard, projectResult]) => {
      if (!current) return
      setDashboardData(dashboard)
      const projectRows = rowsFrom(projectResult)
      setProjects(projectRows)
      if (projectResult?.pagination) setProjectPagination(projectResult.pagination)
      setDataError('')
    }).catch(() => { if (current) setDataError('Não foi possível carregar os dados da empresa. Verifique a conexão e tente novamente.') })
      .finally(() => { if (current) setDataLoading(false) })
    return () => { current = false }
  }, [session?.token, dataRefresh, billingUiEnabled, billingGate])

  useEffect(() => { if (session?.role === 'TECNICO_SEGURANCA') setActiveMenu('Segurança do Trabalho') }, [session?.role])

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(''), 3000)
    return () => window.clearTimeout(timer)
  }, [toast])

  // Loaders are declared below; keeping this effect before the auth return preserves hook order.
  // eslint-disable-next-line react/immutability, react-hooks/exhaustive-deps
    useEffect(() => { if (!session?.token || (billingUiEnabled && (billingGate.token !== session.token || billingGate.loading || !billingGate.active))) return undefined; const params = query.trim() ? { search: query.trim(), page: 1 } : { page: 1 }; if (activeMenu === 'Projetos e obras') { loadProjects(params); loadClients({ page: 1, pageSize: 100 }) } if (activeMenu === 'Clientes' || activeMenu === 'Portal do cliente') loadClients(params); if (activeMenu === 'Estoque') loadStock(params); if (activeMenu === 'Fornecedores') loadSuppliers(params); if (activeMenu === 'Compras') { loadPurchaseRequests(params); void loadQuotations(params) } if (activeMenu === 'Financeiro') { loadProjects({ page: 1, pageSize: 100 }); loadPayables(params); loadReceivables(params) } if (activeMenu === 'Equipamentos') { loadEquipments(params); loadMaintenances(params) } if (activeMenu === 'Agenda de campo') loadAgenda(params); if (activeMenu === 'Documentos') { loadDocuments({ ...params, scope: 'company' }); loadProjects({ page: 1, pageSize: 100 }) } if (activeMenu === 'Contratos') { loadDocuments({ ...params, scope: 'contracts' }); loadProjects({ page: 1, pageSize: 100 }) } return undefined }, [activeMenu, query, session?.token, billingGate, billingUiEnabled])

  // Hook precisa ficar antes de qualquer return condicional (ordem de hooks do React).
  useEffect(() => {
    const activeGroup = menuGroups.find((group) => group.items.some(({ label }) => label === activeMenu))
    if (activeGroup && activeGroup.title !== 'INÍCIO') {
      setExpandedNavGroups((current) => current[activeGroup.title] ? current : { ...current, [activeGroup.title]: true })
    }
  }, [activeMenu])

  async function handleLogin(event) {
    event.preventDefault()
    const form = event.currentTarget
    const email = String(form.querySelector('[name="email"]')?.value || '').trim()
    const password = form.querySelector('[name="password"]')?.value
    if (!email || !password) return setAuthError('Preencha seu e-mail e senha para continuar.')
    setAuthError('')
    try {
      const { response, result } = await fetchAuthResponse(`${API_URL}/auth/login`, { email, password })
      if (!response.ok) throw new Error(result.error || 'Não foi possível entrar. Confira seu e-mail e sua senha.')
      if (!result.token || !result.user || !result.company) throw new Error('O servidor não concluiu o acesso. Tente novamente.')
      const nextSession = { token: result.token, userId: result.user.id, email: result.user.email, userName: result.user.name, companyName: result.company.name, role: result.user.role, permissions: result.user.permissions || [], companyId: result.user.companyId }
      localStorage.setItem('nexora-session', JSON.stringify(nextSession)); setSession(nextSession)
    } catch (error) { setAuthError(error.message || 'Não foi possível entrar. Tente novamente.') }
  }

  async function handleSignup(event) {
    event.preventDefault()
    const signupForm = event.currentTarget
    const form = new FormData(event.currentTarget)
    setAuthError(''); setAuthInfo('')
    const isJoinRequest = form.get('registrationType') === 'join'
    if (!isValidCnpj(form.get('cnpj'))) return setAuthError('Informe um CNPJ válido antes de continuar.')
    const submittedZipCode = String(form.get('zip_code') || '').replace(/\D/g, '')
    if (submittedZipCode && submittedZipCode.length !== 8) return setAuthError('Confira o CEP: informe os 8 números ou deixe o campo em branco.')
    const email = String(form.get('email') || '').trim()
    const password = String(form.get('password') || '')
    const logoFile = form.get('admission_logo_file')
    if (!isJoinRequest && logoFile?.size && (logoFile.size > 1024 * 1024 || !['image/png', 'image/jpeg'].includes(logoFile.type))) return setAuthError('Envie a logo em PNG ou JPG com até 1 MB.')
    let logoDataUrl = ''
    try { if (!isJoinRequest && logoFile?.size) logoDataUrl = await fileAsDataUrl(logoFile) } catch (error) { return setAuthError(error.message) }
    const payload = isJoinRequest
      ? { termsAccepted: form.get('termsAccepted') === 'on', cnpj: normalizeCnpj(form.get('cnpj')), name: form.get('userName'), email, password, phone: form.get('phone'), job_title: form.get('job_title'), department: form.get('department') }
      : { termsAccepted: form.get('termsAccepted') === 'on', companyName: form.get('trade_name'), legalName: form.get('legal_name'), cnpj: form.get('cnpj'), userName: form.get('userName'), email, password, company_email: form.get('company_email'), phone: form.get('company_phone'), segment: form.get('segment'), zip_code: form.get('zip_code'), address: form.get('address'), address_number: form.get('address_number'), complement: form.get('complement'), district: form.get('district'), city: form.get('city'), state: form.get('state'), website: form.get('website'), admission_logo_data_url: logoDataUrl, admission_document_keys: form.getAll('admission_document_keys'), salary_bank_name: form.get('salary_bank_name'), reimbursement_dinner: form.get('reimbursement_dinner'), reimbursement_lunch: form.get('reimbursement_lunch'), reimbursement_breakfast: form.get('reimbursement_breakfast') }
    try {
      const { response, result } = await fetchAuthResponse(`${API_URL}/auth/${isJoinRequest ? 'join-request' : 'register'}`, payload)
      if (!response.ok) throw new Error(result.error || 'Não foi possível concluir o cadastro.')
      if (isJoinRequest) { setAuthInfo(result.message || 'Pedido enviado. Aguarde a aprovação de um administrador da empresa.'); signupForm.reset(); return }
      if (!result.token || !result.user || !result.company) throw new Error('O servidor não concluiu o cadastro. Tente novamente.')
      const nextSession = { token: result.token, userId: result.user.id, email: result.user.email, userName: result.user.name, companyName: result.company.name, role: result.user.role, permissions: result.user.permissions || [], companyId: result.user.companyId, companySegment: form.get('segment') }
      localStorage.setItem('nexora-session', JSON.stringify(nextSession)); setSession(nextSession)
    } catch (error) { setAuthError(error.message || 'Não foi possível concluir o cadastro.') }
  }

  function logout() {
    localStorage.removeItem('nexora-session')
    setSession(null)
    setAuthView('login')
    setShowAuth(false)
    setShowPlans(false)
    setBillingGate({ token: null, loading: false, active: false, error: '' })
  }

  const requestedLegalPage = new URLSearchParams(window.location.search).get('legal')
  if (requestedLegalPage && ['privacidade', 'termos', 'cookies', 'reembolso', 'lgpd'].includes(requestedLegalPage)) return <LegalPages page={requestedLegalPage} />
  if (new URLSearchParams(window.location.search).get('checkout') === 'success') return <CheckoutSuccessPage />

  if (!session?.token) return showClientPortal
    ? <ClientPortal initialSession={(() => { try { return JSON.parse(localStorage.getItem('nexora-client-portal-session') || 'null') } catch { return null } })()} onExit={() => setShowClientPortal(false)} />
    : showAuth
    ? <><button className="auth-back-button" onClick={() => { setAuthError(''); setAuthInfo(''); setStripeCheckoutAfterAuth(false); setShowAuth(false) }}>← Voltar à página inicial</button><AuthScreen view={authView} setView={(view) => { setAuthError(''); setAuthInfo(''); setAuthView(view) }} error={authError} info={authInfo} onLogin={handleLogin} onSignup={handleSignup} /></>
    : showPlans
        ? <PublicPlansPage onBack={() => setShowPlans(false)} onSelect={() => { setAuthError(''); setAuthView('signup'); setStripeCheckoutAfterAuth(true); setShowAuth(true); setShowPlans(false) }} onLogin={() => { setAuthError(''); setAuthView('login'); setStripeCheckoutAfterAuth(true); setShowAuth(true); setShowPlans(false) }} />
      : <NexoraLandingPage onRestricted={() => { setAuthError(''); setAuthView('login'); setShowAuth(true) }} onPortal={() => setShowClientPortal(true)} onSelectPlans={() => setShowPlans(true)} />

  const billingPending = billingUiEnabled && (billingGate.token !== session.token || billingGate.loading)
  const can = (module, action) => canAccess(session, module, action)
  if (billingPending) return <div className="subscription-required-shell"><img src={LOGO_URL} alt="Nexora" /><p>Verificando a assinatura da empresa…</p></div>
  if (billingUiEnabled && !billingGate.active) return <div className="subscription-required-shell"><header><img src={LOGO_URL} alt="Nexora" /><div><strong>{session.companyName}</strong><button className="outline-button" onClick={logout}>Sair</button></div></header><main><SubscriptionPage session={session} can={can} required /></main></div>

  const normalizedQuery = query.trim().toLowerCase()
  const filteredProjects = normalizedQuery ? projects.filter((project) => `${project.name} ${project.location} ${project.code}`.toLowerCase().includes(normalizedQuery)) : projects
  const initials = session.userName.split(' ').map((name) => name[0]).join('').slice(0, 2).toUpperCase()
  const companyInitials = session.companyName.split(' ').map((name) => name[0]).join('').slice(0, 2).toUpperCase()
  const breadcrumbTitle = activeMenu === 'Nexora AI' ? 'Assistente' : activeMenu
  function retryData() { setDataError(''); setDataRefresh((current) => current + 1) }

  function notify(message) { setToast(message) }
  async function assignProjectClient(project, clientId) { try { const response = await fetch(`${API_URL}/projects/${project.id}/client`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ client_id: clientId || null }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Não foi possível vincular o cliente.'); setProjects((current) => current.map((item) => item.id === project.id ? { ...item, client_id: result.client_id } : item)); notify(result.client_id ? 'Cliente vinculado à obra.' : 'Vínculo do cliente removido.') } catch (error) { notify(error.message || 'Não foi possível vincular o cliente.') } }
  async function createProject(project) { const response = await fetch(`${API_URL}/projects`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(project) }); if (!response.ok) return notify('Não foi possível criar a obra.'); const created = await response.json(); setProjects((current) => [{ ...created, tone: 'blue', due: created.endDate ? new Date(`${created.endDate}T12:00:00`).toLocaleDateString('pt-BR') : 'A definir' }, ...current]); setShowProjectModal(false); notify('Obra criada com sucesso.') }
  async function updateProject(project) { if (!project.id) return; const response = await fetch(`${API_URL}/projects/${project.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(project) }); if (!response.ok) return notify('Não foi possível editar a obra.'); setProjects((current) => current.map((item) => item.id === project.id ? { ...item, ...project } : item)); setEditingProject(null); notify('Dados da obra atualizados.') }
  async function createSupply(purchase) { try { const targetProject = projects.find((project) => project.name === purchase.obra); for (const item of purchase.items) { const productResponse = await fetch(`${API_URL}/products`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ name: item.name, category: item.category, unit: 'UN' }) }); if (!productResponse.ok) throw new Error('produto'); const product = await productResponse.json(); const movementResponse = await fetch(`${API_URL}/inventory/movements`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ product_id: product.id, project_id: targetProject?.id || null, type: 'ENTRADA', quantity: Number(item.amount), note: `Compra de ${purchase.purchaseDate || 'data não informada'}${purchase.invoice ? ` · ${purchase.invoice}` : ''}` }) }); if (!movementResponse.ok) throw new Error('movimentação') } const rows = await fetch(`${API_URL}/inventory`, { headers: { Authorization: `Bearer ${session.token}` } }).then((response) => response.json()); setSupplies(rows.map((row) => ({ name: row.product_name, category: row.sku || 'Produto', amount: `${row.quantity} un.`, status: row.quantity <= 0 ? 'Crítico' : 'Em dia', tone: row.quantity <= 0 ? 'red' : 'green', obra: row.project_id || 'Estoque central' }))); setShowSupplyModal(false); notify(`${purchase.items.length} insumo(s) salvo(s) no estoque.`) } catch (error) { console.error(error); notify('Não foi possível salvar a compra no estoque.') } }
  async function loadSuppliers(params = {}) { const queryParams = new URLSearchParams({ page: supplierPagination.page, pageSize: supplierPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/suppliers?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar fornecedores.'); const result = await response.json(); setSuppliers(result.data || result); if (result.pagination) setSupplierPagination(result.pagination) }
  async function loadProjects(params = {}) { const queryParams = new URLSearchParams({ page: projectPagination.page, pageSize: projectPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/projects?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar projetos.'); const result = await response.json(); setProjects(rowsFrom(result)); if (result.pagination) setProjectPagination(result.pagination) }
  async function loadClients(params = {}) { const queryParams = new URLSearchParams({ page: clientPagination.page, pageSize: clientPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/clients?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar clientes.'); const result = await response.json(); setClients(rowsFrom(result)); if (result.pagination) setClientPagination(result.pagination) }
  async function loadStock(params = {}) { const queryParams = new URLSearchParams({ page: stockPagination.page, pageSize: stockPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/inventory?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar o estoque.'); const result = await response.json(); setSupplies(rowsFrom(result).map((row) => ({ id: row.product_id, name: row.product_name, category: row.sku || 'Produto', amount: `${row.quantity} un.`, quantity: row.quantity, status: row.quantity <= 0 ? 'Crítico' : 'Em dia', tone: row.quantity <= 0 ? 'red' : 'green', project_id: row.project_id, obra: row.project_id || 'Estoque central' }))); if (result.pagination) setStockPagination(result.pagination) }
  async function loadPurchaseRequests(params = {}) { const queryParams = new URLSearchParams({ page: purchasePagination.page, pageSize: purchasePagination.pageSize, ...params }); const response = await fetch(`${API_URL}/purchase-requests?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar compras.'); const result = await response.json(); setPurchaseRequests(rowsFrom(result)); if (result.pagination) setPurchasePagination(result.pagination) }
  async function loadQuotations(params = {}) { const queryParams = new URLSearchParams({ page: quotationPagination.page, pageSize: quotationPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/quotations?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar cotações.'); const result = await response.json(); setQuotations(rowsFrom(result)); if (result.pagination) setQuotationPagination(result.pagination) }
  async function loadPayables(params = {}) { const queryParams = new URLSearchParams({ page: payablePagination.page, pageSize: payablePagination.pageSize, ...params }); const response = await fetch(`${API_URL}/accounts-payable?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar contas a pagar.'); const result = await response.json(); setPayables(rowsFrom(result)); if (result.pagination) setPayablePagination(result.pagination) }
  async function loadReceivables(params = {}) { const queryParams = new URLSearchParams({ page: receivablePagination.page, pageSize: receivablePagination.pageSize, ...params }); const response = await fetch(`${API_URL}/accounts-receivable?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar contas a receber.'); const result = await response.json(); setReceivables(rowsFrom(result)); if (result.pagination) setReceivablePagination(result.pagination) }
  async function loadEquipments(params = {}) { const queryParams = new URLSearchParams({ page: equipmentPagination.page, pageSize: equipmentPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/equipment?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar equipamentos.'); const result = await response.json(); setEquipments(rowsFrom(result)); if (result.pagination) setEquipmentPagination(result.pagination) }
  async function loadMaintenances(params = {}) { const queryParams = new URLSearchParams({ page: maintenancePagination.page, pageSize: maintenancePagination.pageSize, ...params }); const response = await fetch(`${API_URL}/maintenance?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar manutenções.'); const result = await response.json(); setMaintenances(rowsFrom(result)); if (result.pagination) setMaintenancePagination(result.pagination) }
  async function loadAgenda(params = {}) { const queryParams = new URLSearchParams({ page: agendaPagination.page, pageSize: agendaPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/field-activities?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar a agenda.'); const result = await response.json(); setActivities(rowsFrom(result)); if (result.pagination) setAgendaPagination(result.pagination) }
  async function loadDocuments(params = {}) { const queryParams = new URLSearchParams({ page: documentPagination.page, pageSize: documentPagination.pageSize, ...params }); const response = await fetch(`${API_URL}/documents?${queryParams}`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível carregar documentos.'); const result = await response.json(); setDocuments(rowsFrom(result)); if (result.pagination) setDocumentPagination(result.pagination) }
  async function saveSupplier(supplier, editingId) { const response = await fetch(`${API_URL}/suppliers${editingId ? `/${editingId}` : ''}`, { method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(supplier) }); if (!response.ok) return notify('Não foi possível salvar o fornecedor.'); await loadSuppliers(); notify(editingId ? 'Fornecedor atualizado.' : 'Fornecedor criado.') }
  async function archiveSupplier(supplier) { const response = await fetch(`${API_URL}/suppliers/${supplier.id}/archive`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível arquivar o fornecedor.'); await loadSuppliers(); notify('Fornecedor arquivado.') }
  async function saveClient(client, editingId) { const response = await fetch(`${API_URL}/clients${editingId ? `/${editingId}` : ''}`, { method: editingId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(client) }); if (!response.ok) return notify('Não foi possível salvar o cliente.'); const saved = await response.json(); setClients((current) => editingId ? current.map((item) => item.id === editingId ? saved : item) : [saved, ...current]); notify(editingId ? 'Cliente atualizado.' : 'Cliente criado.') }
  async function archiveClient(client) { const response = await fetch(`${API_URL}/clients/${client.id}/archive`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível arquivar o cliente.'); setClients((current) => current.filter((item) => item.id !== client.id)); notify('Cliente arquivado.') }
  async function createPurchaseRequest(requestData) { try { const { items = [], ...details } = requestData; const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }; const response = await fetch(`${API_URL}/purchase-requests`, { method: 'POST', headers, body: JSON.stringify({ ...details, requester_id: session.userId }) }); const created = await response.json(); if (!response.ok) throw new Error(created.error || 'Não foi possível criar a solicitação.'); for (const item of items) { const itemResponse = await fetch(`${API_URL}/purchase-requests/${created.id}/items`, { method: 'POST', headers, body: JSON.stringify(item) }); if (!itemResponse.ok) throw new Error('Não foi possível registrar os itens da solicitação.'); } setPurchaseRequests((current) => [created, ...current]); setShowPurchaseRequestModal(false); notify('Solicitação semanal enviada para o setor de compras.') } catch (error) { notify(error.message || 'Não foi possível criar a solicitação.') } }
  async function recordInventoryMovement(data) { try { const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }; let productId = data.product_id; if (!productId) { const productResponse = await fetch(`${API_URL}/products`, { method: 'POST', headers, body: JSON.stringify({ name: data.product_name, category: 'Ferramenta', unit: 'UN' }) }); const product = await productResponse.json(); if (!productResponse.ok) throw new Error(product.error || 'Não foi possível localizar o item.'); productId = product.id } const response = await fetch(`${API_URL}/inventory/movements`, { method: 'POST', headers, body: JSON.stringify({ product_id: productId, project_id: data.project_id || null, type: data.action === 'RETIRADA' ? 'SAIDA' : 'ENTRADA', quantity: Number(data.quantity), note: `[${data.action === 'RETIRADA' ? 'EMPRESTIMO' : 'DEVOLUCAO'}] ${data.employee_name} · ${data.note || ''}` }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Não foi possível registrar a movimentação.'); await loadStock(); setShowSupplyModal(false); notify(data.action === 'RETIRADA' ? 'Empréstimo registrado.' : 'Devolução registrada.') } catch (error) { notify(error.message || 'Não foi possível registrar a movimentação.') } }
  async function selectQuotation(quotation) { const response = await fetch(`${API_URL}/quotations/${quotation.id}/select`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível aprovar a cotação.'); const result = await response.json(); setQuotations((current) => current.map((item) => item.purchase_request_id === quotation.purchase_request_id ? { ...item, status: item.id === quotation.id ? 'SELECIONADA' : 'RECUSADA' } : item)); notify(`Cotação aprovada. Ordem ${result.orderId} criada.`) }
  async function settleAccount(type, account, details) { try { const { proof_file: proofFile, ...settlement } = details; if (proofFile?.size) { const upload = new FormData(); upload.append('file', proofFile); upload.append('scope', 'company'); upload.append('category', 'Comprovante financeiro'); upload.append('name', proofFile.name); upload.append('related_entity', 'FINANCIAL_ACCOUNT'); upload.append('related_id', settlement.account_id); const uploadedResponse = await fetch(`${API_URL}/documents/upload`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, body: upload }); const uploaded = await uploadedResponse.json().catch(() => ({})); if (!uploadedResponse.ok) throw new Error(uploaded.error || 'Não foi possível anexar o comprovante.'); settlement.proof_document_id = uploaded.id } const response = await fetch(`${API_URL}/finance/settlements`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(settlement) }); const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.error || 'Não foi possível registrar a baixa.'); await Promise.all([loadPayables(), loadReceivables()]); return true } catch (error) { notify(error.message || 'Não foi possível registrar a baixa.'); return false } }
  async function createAccount(type, data) { try { const response = await fetch(`${API_URL}/finance/accounts`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ ...data, account_type: type === 'payable' ? 'PAGAR' : 'RECEBER' }) }); const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.error || 'Não foi possível criar o lançamento.'); const created = result.accounts || []; if (type === 'payable') setPayables((current) => [...created, ...current]); else setReceivables((current) => [...created, ...current]); notify(created.length > 1 ? `${created.length} parcelas/ocorrências financeiras criadas.` : 'Lançamento financeiro criado.'); return true } catch (error) { notify(error.message); return false } }
  async function createResource(resource, data, update) { const response = await fetch(`${API_URL}/${resource}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(data) }); if (!response.ok) { notify('Não foi possível salvar o registro.'); return false } const created = await response.json(); update((current) => [created, ...current]); notify('Registro criado com sucesso.'); return true }
  async function updateResource(resource, item, data, update) { const response = await fetch(`${API_URL}/${resource}/${item.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify(data) }); if (!response.ok) { notify('Não foi possível atualizar o registro.'); return false } const updated = await response.json(); update((current) => current.map((currentItem) => currentItem.id === item.id ? updated : currentItem)); notify('Registro atualizado.'); return true }
  async function deleteResource(resource, item, update) { if (!window.confirm('Confirma a exclusão deste registro?')) return; const response = await fetch(`${API_URL}/${resource}/${item.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível excluir o registro.'); update((current) => current.filter((currentItem) => currentItem.id !== item.id)); notify('Registro excluído.') }
  async function uploadDocument(formData) { const response = await fetch(`${API_URL}/documents/upload`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, body: formData }); if (!response.ok) return notify('Não foi possível enviar o documento.'); const created = await response.json(); setDocuments((current) => [created, ...current]); notify('Documento enviado com segurança.') }
  async function downloadDocument(document) { const response = await fetch(`${API_URL}/documents/${document.id}/download`, { headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Download não autorizado ou arquivo indisponível.'); const blob = await response.blob(); const url = URL.createObjectURL(blob); const anchor = window.document.createElement('a'); anchor.href = url; anchor.download = document.name; anchor.click(); URL.revokeObjectURL(url); notify('Download iniciado.') }
  async function archiveDocument(document) { const response = await fetch(`${API_URL}/documents/${document.id}/archive`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível arquivar o documento.'); setDocuments((current) => current.filter((item) => item.id !== document.id)); notify('Documento arquivado.') }
  async function deleteDocument(document) { if (!window.confirm(`Excluir ${document.name}?`)) return; const response = await fetch(`${API_URL}/documents/${document.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.token}` } }); if (!response.ok) return notify('Não foi possível excluir o documento.'); setDocuments((current) => current.filter((item) => item.id !== document.id)); notify('Documento excluído.') }
  async function renameDocument(document, name) { const response = await fetch(`${API_URL}/documents/${document.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ name, category: document.category, path: document.path, version: document.version, scope: document.scope || 'company', folder_id: document.folder_id || null }) }); if (!response.ok) return notify('Não foi possível renomear o documento.'); setDocuments((current) => current.map((item) => item.id === document.id ? { ...item, name } : item)); notify('Documento renomeado.') }
  async function setDocumentVisibility(document, projectId, visible) { try { const response = await fetch(`${API_URL}/documents/${document.id}/portal-visibility`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ visible, project_id: projectId }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Não foi possível alterar a liberação.'); setDocuments((current) => current.map((item) => item.id === document.id ? { ...item, ...result } : item)); notify(visible ? 'Documento liberado no portal do cliente.' : 'Documento removido do portal.') } catch (error) { notify(error.message || 'Não foi possível alterar a liberação.') } }

  const liveStats = dashboardData
  if (dataLoading) return <DataState message="Carregando os dados da empresa…" />
  if (dataError) return <DataState message={dataError} action={<button className="blue-button" onClick={retryData}>Tentar novamente</button>} />
  visualPageApi = { projects: { pagination: projectPagination, onLoad: loadProjects }, stock: { pagination: stockPagination, onLoad: loadStock }, clients: { pagination: clientPagination, onLoad: loadClients }, suppliers: { pagination: supplierPagination, onLoad: loadSuppliers }, purchases: { pagination: purchasePagination, onLoad: loadPurchaseRequests }, finance: { pagination: payablePagination, onLoad: loadPayables }, equipment: { pagination: equipmentPagination, onLoad: loadEquipments }, agenda: { pagination: agendaPagination, onLoad: loadAgenda }, documents: { pagination: documentPagination, onLoad: loadDocuments } }
  return <div className="nexora-shell">
    <a className="skip-to-main" href="#main-content">Pular para o conteúdo principal</a>
    {sidebarOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)} />}
    <aside className={`nexora-sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="nexora-brand"><img src={LOGO_URL} alt="Nexora" /><span>gestão inteligente para obras</span></div>
      <div className="company-switcher"><div className="company-avatar">{companyInitials}</div><div><strong>{session.companyName}</strong><small>Plano profissional</small></div><ChevronDown size={15} /></div>
      <nav className="nexora-nav">{menuGroups.map((group) => {
        const items = group.items.filter(({ label }) => (session.role !== 'TECNICO_SEGURANCA' || ['Funcionários', 'Segurança do Trabalho'].includes(label)) && (label !== 'Funcionários' || can('employees', 'view')) && (label !== 'Segurança do Trabalho' || can('safety_certificates', 'view')) && (label !== 'Equipes' || can('teams', 'view')) && (label !== 'Portal do cliente' || session.role === 'ADMINISTRADOR'))
        if (!items.length) return null
        const collapsible = group.title !== 'INÍCIO'
        const expanded = !collapsible || Boolean(expandedNavGroups[group.title])
        const groupId = `nav-group-${group.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`
        return <section className={`nav-group${collapsible ? ' nav-group-collapsible' : ''}${expanded ? ' expanded' : ''}`} key={group.title}>{collapsible ? <button type="button" className="nav-group-toggle" aria-expanded={expanded} aria-controls={groupId} onClick={() => setExpandedNavGroups((current) => ({ ...current, [group.title]: !current[group.title] }))}><span className="nav-label">{group.title}</span><ChevronDown className={`nav-chevron ${expanded ? 'expanded' : ''}`} size={14} /></button> : <span className="nav-label">{group.title}</span>}{expanded && <div className="nav-group-items" id={groupId}>{items.map(({ label, icon: Icon }) => <div className="nav-item-wrap" key={label}><button aria-label={label === 'Nexora AI' ? 'Nexora AI' : undefined} aria-expanded={label === 'Financeiro' ? financeMenuExpanded : undefined} aria-controls={label === 'Financeiro' ? 'finance-sidebar-submenu' : undefined} className={activeMenu === label ? 'selected' : ''} onClick={() => { setActiveMenu(label); if (label === 'Financeiro') setFinanceMenuExpanded((expanded) => !expanded); else setSidebarOpen(false) }}><Icon size={18} />{label === 'Nexora AI' ? null : <span>{label}</span>}{label === 'Projetos e obras' && <b>{projects.length}</b>}{label === 'Financeiro' && <ChevronDown className={`nav-chevron ${financeMenuExpanded ? 'expanded' : ''}`} size={15} />}</button>{label === 'Financeiro' && financeMenuExpanded && <div className="nav-submenu" id="finance-sidebar-submenu">{financeMenuItems.map(([key, title]) => <button key={key} className={activeMenu === 'Financeiro' && financeTab === key ? 'selected' : ''} onClick={() => { setFinanceTab(key); setActiveMenu('Financeiro'); setFinanceMenuExpanded(true); setSidebarOpen(false) }}><span>{title}</span></button>)}</div>}</div>)}</div>}</section>
      })}<section className="nav-group nav-account-group"><span className="nav-label">SUA CONTA</span>{session.role === 'ADMINISTRADOR' && <button className={activeMenu === 'Assinaturas' ? 'selected' : ''} onClick={() => { setActiveMenu('Assinaturas'); setSidebarOpen(false) }}><CreditCard size={18} /><span>Assinaturas</span></button>}<button className={activeMenu === 'Configurações' ? 'selected' : ''} onClick={() => { setActiveMenu('Configurações'); setSidebarOpen(false) }}><Settings2 size={18} /><span>Configurações</span></button><button className={activeMenu === 'Ajuda' ? 'selected' : ''} onClick={() => { setActiveMenu('Ajuda'); setSidebarOpen(false) }}><CircleHelp size={18} /><span>Central de ajuda</span></button></section></nav>
      <div className="profile"><div className="user-avatar">{initials}</div><div><strong>{session.userName}</strong><small>{session.role === 'TECNICO_SEGURANCA' ? 'Técnico de Segurança' : session.role === 'ADMINISTRADOR' ? 'Administrador' : session.role || 'Usuário'}</small></div><button title="Sair" onClick={logout}><LogOut size={15} /></button></div>
    </aside>
    <main className="nexora-main" id="main-content" tabIndex="-1">
      <header className="nexora-topbar"><button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button><div className="crumb"><span>Espaço de trabalho</span><ArrowRight size={13} /><strong>{breadcrumbTitle}</strong></div><div className="top-actions"><label className="search-box"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar em sua operação" /></label><button className="notification" onClick={() => notify('Você não tem novas notificações.')} title="Notificações"><Bell size={18} /><i /></button><div className="top-user"><div className="user-avatar small">{initials}</div><span>{session.userName}</span><ChevronDown size={14} /></div></div></header>
      <div className="workspace-content"><AnimatePresence mode="wait" initial={false}><motion.div key={`${activeMenu}-${activeMenu === 'Financeiro' ? financeTab : ''}`} className="workspace-view" initial={prefersReducedMotion ? false : { opacity: 0, y: 12, scale: 0.985, filter: 'blur(7px)' }} animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }} exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -7, scale: 0.99, filter: 'blur(4px)' }} transition={prefersReducedMotion ? { duration: 0 } : { opacity: { duration: 0.28 }, y: { type: 'spring', stiffness: 260, damping: 28 }, scale: { type: 'spring', stiffness: 250, damping: 28 }, filter: { duration: 0.3 } }}>{activeMenu === 'Visão geral' && <Overview projects={filteredProjects} liveStats={liveStats} onNavigate={setActiveMenu} />}{activeMenu === 'Assinaturas' && <SubscriptionPage session={session} can={can} />}{activeMenu === 'Tarefas' && <InternalRequestsPage session={session} notify={notify} can={can} />}{activeMenu === 'Projetos e obras' && <ProjectsPage projects={filteredProjects} clients={clients} onAssignClient={assignProjectClient} onNew={() => { setEditingProject(null); setShowProjectModal(true) }} onEdit={setEditingProject} notify={notify} session={session} />}{activeMenu === 'Diário de Obra' && <WorkDiaryPage session={session} can={can} canEquipment={can('equipment', 'view')} notify={notify} />}{activeMenu === 'Portal do cliente' && <ClientPortalAccessPage clients={clients} pagination={clientPagination} onLoad={loadClients} session={session} />}{activeMenu === 'Funcionários' && <EmployeesPage session={session} can={can} notify={notify} />}{activeMenu === 'Segurança do Trabalho' && <SafetyPage session={session} can={can} notify={notify} />}{activeMenu === 'Equipes' && <TeamsPage session={session} can={can} notify={notify} />}{activeMenu === 'Estoque' && <StockPage supplies={supplies} projects={projects} onNew={() => setShowSupplyModal(true)} onNewRequest={() => setShowPurchaseRequestModal(true)} onCreateRequest={createPurchaseRequest} onRecordMovement={recordInventoryMovement} notify={notify} />}{activeMenu === 'Fornecedores' && <SuppliersPage suppliers={suppliers} pagination={supplierPagination} onLoad={loadSuppliers} onSave={saveSupplier} onArchive={archiveSupplier} notify={notify} can={can} />}{activeMenu === 'Compras' && <PurchasesPage requests={purchaseRequests} quotations={quotations} session={session} projects={projects} onCreateRequest={createPurchaseRequest} onSelectQuotation={selectQuotation} onStockUpdated={() => loadStock({ page: 1 })} notify={notify} />}{activeMenu === 'Financeiro' && <FinancePage activeTab={financeTab} projects={projects} suppliers={suppliers} payables={payables} receivables={receivables} onSettle={settleAccount} onCreate={createAccount} notify={notify} can={can} session={session} />}{activeMenu === 'Equipamentos' && <EquipmentPage equipments={equipments} maintenances={maintenances} onCreate={(data) => createResource('equipment', data, setEquipments)} onEdit={(item, data) => updateResource('equipment', item, data, setEquipments)} onDelete={(item) => deleteResource('equipment', item, setEquipments)} onMaintenanceCreate={(data) => createResource('maintenance', data, setMaintenances)} onMaintenanceEdit={(item, data) => updateResource('maintenance', item, data, setMaintenances)} onMaintenanceDelete={(item) => deleteResource('maintenance', item, setMaintenances)} />}{activeMenu === 'Agenda de campo' && <AgendaPage activities={activities} onCreate={(data) => createResource('field-activities', data, setActivities)} onEdit={(item, data) => updateResource('field-activities', item, data, setActivities)} onDelete={(item) => deleteResource('field-activities', item, setActivities)} notify={notify} />}{['Documentos', 'Contratos'].includes(activeMenu) && <DocumentsPage scope={activeMenu === 'Contratos' ? 'contracts' : 'company'} session={session} documents={documents} onUpload={uploadDocument} onDownload={downloadDocument} onArchive={archiveDocument} onDelete={deleteDocument} onRename={renameDocument} notify={notify} can={can} projects={projects} onPortalVisibility={setDocumentVisibility} />}{activeMenu === 'Clientes' && <ClientsPage clients={clients} pagination={clientPagination} onLoad={loadClients} onSave={saveClient} onArchive={archiveClient} can={can} />}{activeMenu === 'Configurações' && <SettingsPage session={session} setSession={setSession} notify={notify} />}{activeMenu === 'Ajuda' && <HelpPage notify={notify} />}{activeMenu === 'Nexora AI' && <NexoraAIChat session={session} aiDraft={aiDraft} setAiDraft={setAiDraft} aiMessages={aiMessages} setAiMessages={setAiMessages} aiLoading={aiLoading} setAiLoading={setAiLoading} aiError={aiError} setAiError={setAiError} />}{!['Visão geral', 'Assinaturas', 'Tarefas', 'Projetos e obras', 'Diário de Obra', 'Portal do cliente', 'Funcionários', 'Segurança do Trabalho', 'Equipes', 'Estoque', 'Fornecedores', 'Compras', 'Financeiro', 'Equipamentos', 'Agenda de campo', 'Documentos', 'Contratos', 'Clientes', 'Configurações', 'Ajuda', 'Nexora AI'].includes(activeMenu) && <BusinessModulePage module={activeMenu} liveStats={liveStats} session={session} />}</motion.div></AnimatePresence></div>
<GlobalPagination activeMenu={activeMenu} />
    </main>
    {(showProjectModal || editingProject) && <ProjectModal project={editingProject} clients={clients} onClose={() => { setShowProjectModal(false); setEditingProject(null) }} onCreate={editingProject ? updateProject : createProject} />}
    {showSupplyModal && <StockMovementModal supplies={supplies} projects={projects} onClose={() => setShowSupplyModal(false)} onSubmit={recordInventoryMovement} />}
    {showPurchaseRequestModal && <PurchaseRequestModal projects={projects} onClose={() => setShowPurchaseRequestModal(false)} onCreate={createPurchaseRequest} />}
    {toast && <div className="toast"><Check size={17} />{toast}</div>}
    {subscriptionNotice && <div className="modal-layer subscription-notice-layer" onClick={() => setSubscriptionNotice('')}><section className="modal-card subscription-notice-card" role="alertdialog" aria-modal="true" aria-labelledby="subscription-notice-title" onClick={(event) => event.stopPropagation()}><button type="button" className="modal-x" aria-label="Fechar aviso" onClick={() => setSubscriptionNotice('')}><X size={18} /></button><span className="subscription-notice-icon"><ShieldCheck size={24} /></span><span className="section-kicker">ACESSO SOMENTE PARA CONSULTA</span><h2 id="subscription-notice-title">Assinatura atrasada</h2><p>{subscriptionNotice}</p><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setSubscriptionNotice('')}>Fechar</button><button type="button" className="blue-button" onClick={() => { setSubscriptionNotice(''); setActiveMenu('Assinaturas'); setSidebarOpen(false) }}>Ir para Assinaturas</button></div></section></div>}
  </div>
}

function NexoraLandingPage({ onRestricted, onPortal, onSelectPlans }) {
  const landingRef = useRef(null)
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    const landing = landingRef.current
    if (!landing) return undefined
    const revealItems = landing.querySelectorAll('.nexora-reveal')
    if (prefersReducedMotion) {
      revealItems.forEach((item) => item.classList.add('is-visible'))
      return undefined
    }
    let cancelled = false
    let context
    let observer
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (cancelled) return
      gsap.registerPlugin(ScrollTrigger)
      context = gsap.context(() => {
        gsap.timeline({ defaults: { ease: 'power3.out' } })
          .from('.landing-header', { y: -18, autoAlpha: 0, duration: 0.65 })
          .from('.landing-eyebrow', { y: 18, autoAlpha: 0, duration: 0.55 }, '-=0.28')
          .from('.landing-hero h1', { y: 28, autoAlpha: 0, duration: 0.72 }, '-=0.2')
          .from('.landing-hero-copy > p', { y: 18, autoAlpha: 0, duration: 0.55 }, '-=0.38')
          .from('.landing-hero-actions > *', { y: 14, autoAlpha: 0, duration: 0.48, stagger: 0.1 }, '-=0.28')
          .from('.landing-proof', { y: 12, autoAlpha: 0, duration: 0.45 }, '-=0.25')
          .from('.landing-visual', { scale: 0.96, autoAlpha: 0, duration: 0.85 }, '-=0.65')
          .from('.landing-float-card', { y: 16, autoAlpha: 0, duration: 0.55, stagger: 0.14 }, '-=0.42')

        gsap.to('.landing-float-card', { y: -7, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: 0.5, delay: 2.5 })
        gsap.to('.landing-spark', { scale: 1.16, autoAlpha: 0.7, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1, stagger: 0.65 })
        gsap.to('.ring-a', { rotation: 360, duration: 42, ease: 'none', repeat: -1 })
        gsap.to('.ring-b', { rotation: -360, duration: 34, ease: 'none', repeat: -1 })
        gsap.to('.purpose-center', { y: -6, duration: 3.4, ease: 'sine.inOut', yoyo: true, repeat: -1 })

        if (window.matchMedia('(min-width: 901px)').matches) {
          const story = gsap.timeline({ scrollTrigger: { trigger: '.landing-product-story', start: 'top top', end: '+=1900', pin: true, scrub: 0.9, anticipatePin: 1, invalidateOnRefresh: true } })
          story.to('.landing-story-progress-track i', { scaleX: 1, duration: 3, ease: 'none' }, 0)
            .to('.landing-story-count', { onUpdate() { this.targets()[0].textContent = String(Math.min(3, Math.floor(this.progress() * 3) + 1)).padStart(2, '0') }, duration: 3 }, 0)
            .to('.landing-story-caption:nth-child(1)', { autoAlpha: 0, y: -22, duration: 0.22 }, 0.82)
            .fromTo('.landing-story-caption:nth-child(2)', { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.22 }, 0.9)
            .to('.product-view-planning', { autoAlpha: 0, scale: 0.96, y: -10, duration: 0.24 }, 0.83)
            .fromTo('.product-view-field', { autoAlpha: 0, scale: 1.035, y: 14 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.32 }, 0.93)
            .to('.landing-story-caption:nth-child(2)', { autoAlpha: 0, y: -22, duration: 0.22 }, 1.82)
            .fromTo('.landing-story-caption:nth-child(3)', { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.22 }, 1.9)
            .to('.product-view-field', { autoAlpha: 0, scale: 0.96, y: -10, duration: 0.24 }, 1.83)
            .fromTo('.product-view-control', { autoAlpha: 0, scale: 1.035, y: 14 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.32 }, 1.93)
        }
      }, landing)

      if (!('IntersectionObserver' in window)) {
        revealItems.forEach((item) => {
          item.classList.add('is-visible')
          context.add(() => gsap.from(item, { y: 24, autoAlpha: 0, duration: 0.7, ease: 'power2.out' }))
        })
        return
      }
      observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        context.add(() => gsap.from(entry.target, { y: 24, autoAlpha: 0, duration: 0.7, ease: 'power2.out' }))
        observer.unobserve(entry.target)
      }), { threshold: 0.14 })
      revealItems.forEach((item) => observer.observe(item))
    }).catch(() => revealItems.forEach((item) => item.classList.add('is-visible')))
    return () => { cancelled = true; observer?.disconnect(); context?.revert() }
  }, [prefersReducedMotion])

  useEffect(() => {
    const landing = landingRef.current
    if (!landing || prefersReducedMotion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined
    let cancelled = false
    const cleanups = []
    import('animejs').then(({ animate }) => {
      if (cancelled) return
      const buttons = landing.querySelectorAll('.landing-primary, .landing-text-link, .landing-restricted, .landing-portal-link, .landing-plan-link')
      buttons.forEach((button) => {
        const arrow = button.querySelector('svg')
        const enter = () => {
          animate(button, { scale: 1.035, duration: 230, ease: 'outBack(1.8)' })
          if (arrow) animate(arrow, { x: 4, duration: 220, ease: 'out(3)' })
        }
        const leave = () => {
          animate(button, { scale: 1, duration: 280, ease: 'out(3)' })
          if (arrow) animate(arrow, { x: 0, duration: 260, ease: 'out(3)' })
        }
        button.addEventListener('pointerenter', enter)
        button.addEventListener('pointerleave', leave)
        cleanups.push(() => { button.removeEventListener('pointerenter', enter); button.removeEventListener('pointerleave', leave) })
      })
    })
    return () => { cancelled = true; cleanups.forEach((remove) => remove()) }
  }, [prefersReducedMotion])

  const benefits = [
    { icon: ClipboardList, title: 'Tudo no mesmo fluxo', text: 'Projetos, tarefas, agenda, equipes e documentos ficam conectados em uma única rotina.' },
    { icon: BarChart3, title: 'Mais clareza para decidir', text: 'Acompanhe o andamento da operação e encontre as informações que ajudam no próximo passo.' },
    { icon: UsersRound, title: 'Campo e escritório alinhados', text: 'Aproximamos quem planeja de quem executa, com responsabilidades e prazos mais visíveis.' },
  ]
  const modules = [
    { icon: Factory, label: 'Projetos e obras' }, { icon: CalendarDays, label: 'Agenda de campo' },
    { icon: Package, label: 'Estoque e compras' }, { icon: WalletCards, label: 'Financeiro' },
  ]

  return <div className="nexora-landing" ref={landingRef}>
    <a className="skip-to-main" href="#main-content">Pular para o conteúdo principal</a>
    <header className="landing-header">
      <a className="landing-brand" href="#inicio" aria-label="Nexora, início"><img src={LOGO_URL} alt="Nexora" /></a>
      <nav className="landing-nav" aria-label="Navegação principal"><a href="#sobre">A Nexora</a><a href="#beneficios">Benefícios</a><a href="#historia">Nossa história</a><button className="landing-plan-link" onClick={onSelectPlans}>Planos</button></nav>
      <div className="landing-header-actions"><button className="landing-portal-link" onClick={onPortal}>Portal do cliente</button><button className="landing-restricted" onClick={onRestricted}>Área restrita <ArrowRight size={16} /></button></div>
    </header>

    <main id="main-content" tabIndex="-1">
      <section className="landing-hero" id="inicio">
        <div className="landing-hero-glow" />
        <div className="landing-hero-copy">
          <span className="landing-eyebrow"><span /> GESTÃO QUE ACOMPANHA O CAMPO</span>
          <h1>Da instalação à operação, <em>tudo conectado.</em></h1>
          <p>A Nexora organiza projetos, equipes e recursos para que sua operação avance com mais clareza — do escritório ao campo.</p>
          <div className="landing-hero-actions"><a className="landing-primary" href="#sobre">Conheça a Nexora <ArrowRight size={17} /></a><button className="landing-text-link" onClick={onRestricted}>Acessar minha conta <ArrowRight size={15} /></button></div>
          <div className="landing-proof"><span className="landing-proof-icon"><Warehouse size={17} /></span><span>Feita para a realidade de quem constrói e move o agro.</span></div>
        </div>
        <div className="landing-visual" aria-label="Visão ilustrativa dos módulos Nexora">
          <div className="landing-orbit orbit-one" /><div className="landing-orbit orbit-two" />
          <div className="landing-visual-logo"><img src={LOGO_URL} alt="" /></div>
          <div className="landing-float-card landing-float-top"><span className="landing-mini-icon"><Factory size={17} /></span><span><b>Projetos</b><small>Da implantação à entrega</small></span><span className="landing-live-dot" /></div>
          <div className="landing-feature-core"><div className="landing-core-icon"><Layers3 size={31} /></div><strong>Uma operação.<br />Uma visão.</strong><span>O trabalho conectado, de ponta a ponta.</span></div>
          <div className="landing-float-card landing-float-bottom"><span className="landing-mini-icon green"><UsersRound size={17} /></span><span><b>Equipes em sintonia</b><small>Campo + escritório</small></span><ArrowRight size={15} /></div>
          <span className="landing-spark spark-one">✳</span><span className="landing-spark spark-two">✳</span>
        </div>
        <a className="landing-scroll-cue" href="#sobre"><span>Role para conhecer</span><ChevronDown size={16} /></a>
      </section>

      <section className="landing-section landing-about" id="sobre">
        <div className="landing-section-intro nexora-reveal"><span className="landing-section-kicker">O QUE É A NEXORA</span><h2>Gestão pensada para o trabalho que acontece de verdade.</h2></div>
        <div className="landing-about-copy nexora-reveal"><p>A Nexora é uma plataforma de gestão empresarial para empresas que instalam e acompanham silos e secadores de grãos — e para as muitas frentes que fazem esse trabalho acontecer.</p><p>Projetos, tarefas, agenda de campo, equipamentos, estoque, compras e financeiro ganham um lugar comum. Assim, cada pessoa encontra o contexto necessário para seguir com o trabalho.</p><a href="#modulos" className="landing-inline-link">Veja como as áreas se conectam <ArrowRight size={16} /></a></div>
      </section>

      <section className="landing-modules" id="modulos" aria-label="Áreas conectadas na Nexora">
        <div className="landing-modules-track">{[...modules, ...modules].map(({ icon: Icon, label }, index) => <div className="landing-module-chip" key={`${label}-${index}`}><Icon size={17} />{label}</div>)}</div>
      </section>

      <section className="landing-product-story" aria-label="Como a Nexora conecta cada etapa da operação">
        <div className="landing-product-stage">
          <div className="landing-product-copy">
            <span className="landing-section-kicker"><span className="story-live-dot" /> UMA OPERAÇÃO. CADA ETAPA À VISTA.</span>
            <div className="landing-story-captions">
              <article className="landing-story-caption"><span>01 / PLANEJAMENTO</span><h2>Comece com<br /><em>o plano inteiro.</em></h2><p>Projetos, responsáveis e prazos em uma visão que aproxima a decisão do trabalho em campo.</p></article>
              <article className="landing-story-caption"><span>02 / ACOMPANHAMENTO</span><h2>O campo acontece.<br /><em>A informação chega.</em></h2><p>Diários, equipes e atividades mantêm cada pessoa conectada ao que está acontecendo agora.</p></article>
              <article className="landing-story-caption"><span>03 / CONTROLE</span><h2>Da primeira tarefa<br /><em>à última entrega.</em></h2><p>Materiais, custos e andamento se encontram para sua empresa seguir com mais segurança.</p></article>
            </div>
            <div className="landing-story-progress" aria-hidden="true"><span className="landing-story-progress-track"><i /></span><span className="landing-story-count">01 <small>/ 03</small></span></div>
          </div>

          <div className="landing-product-visual" aria-label="Prévia ilustrativa do painel da Nexora">
            <div className="landing-product-halo" />
            <div className="landing-product-window">
              <div className="product-window-bar"><div className="product-window-brand"><span>N</span> nexora</div><div className="product-window-search">⌕ <span>Buscar na operação</span></div><div className="product-window-avatar">DR</div></div>
              <div className="product-window-body">
                <aside className="product-window-sidebar"><span className="product-side-active"><i /> Visão geral</span><span><i /> Projetos</span><span><i /> Diário de obra</span><span><i /> Equipes</span><span><i /> Suprimentos</span><div className="product-sidebar-company"><b>HA</b><span>Horizonte Agro<small>Plano profissional</small></span></div></aside>
                <div className="product-window-canvas">
                  <div className="product-canvas-heading"><div><small>PAINEL DE OPERAÇÕES</small><strong>O que acontece hoje <span>✳</span></strong><p>Acompanhe o que está acontecendo na sua operação.</p></div><button>+ Novo projeto</button></div>
                  <div className="product-metric-row"><div><small>PROJETOS ATIVOS</small><b>08</b><i>+ 2 este mês</i></div><div><small>EM CAMPO HOJE</small><b>24</b><i>em 3 obras</i></div><div><small>ETAPAS CONCLUÍDAS</small><b>76<span>%</span></b><i>no prazo</i></div></div>
                  <div className="product-view-stack">
                    <div className="product-view product-view-planning"><div className="product-view-heading"><b>Obras em andamento</b><span>Ver todos&nbsp; →</span></div><div className="product-project-row"><span className="project-icon amber">01</span><span><b>Silo Fazenda Horizonte</b><small>Montagem · Rio Verde, GO</small></span><i>EM EXECUÇÃO</i></div><div className="product-project-row"><span className="project-icon blue">02</span><span><b>Unidade Santa Luzia</b><small>Fundação · Jataí, GO</small></span><i>NO PRAZO</i></div><div className="product-project-row"><span className="project-icon green">03</span><span><b>Secador Vale Verde</b><small>Instalação · Mineiros, GO</small></span><i>EM EXECUÇÃO</i></div></div>
                    <div className="product-view product-view-field"><div className="product-view-heading"><b>Diário de obra <span>Hoje, 09:42</span></b><span className="product-status-live"><i /> AO VIVO</span></div><div className="product-field-photo"><div className="field-silo-art"><span /><i /><b /></div><span className="field-photo-tag">FAZENDA HORIZONTE&nbsp; · &nbsp;RIO VERDE, GO</span></div><div className="product-field-footer"><span className="field-avatar-stack"><i>MA</i><i>JP</i><i>+6</i></span><span><b>Equipe de montagem</b><small>8 pessoas registraram atividade</small></span><span className="field-check">✓</span></div></div>
                    <div className="product-view product-view-control"><div className="product-view-heading"><b>Materiais e orçamento</b><span>Atualizado agora</span></div><div className="product-budget"><div><small>ORÇAMENTO UTILIZADO</small><b>R$ 184.650 <span>de R$ 240.000</span></b></div><div className="product-budget-track"><i /></div><small>76% do orçamento planejado</small></div><div className="product-supply-row"><span className="supply-box-icon">▤</span><span><b>Estrutura metálica</b><small>Materiais recebidos na obra</small></span><i>Conferido ✓</i></div><div className="product-supply-row"><span className="supply-box-icon mint">↗</span><span><b>Próxima etapa</b><small>Montagem dos elevadores</small></span><i>Em 2 dias</i></div></div>
                  </div>
                  <div className="product-window-footer"><span><i /> Tudo sincronizado</span><span>Atualizado há poucos segundos</span></div>
                </div>
              </div>
            </div>
            <div className="product-float-note"><span>↗</span><div><b>Uma operação conectada</b><small>Do escritório ao campo</small></div></div>
          </div>
        </div>
      </section>

      <section className="landing-section landing-benefits" id="beneficios">
        <div className="landing-section-intro nexora-reveal"><span className="landing-section-kicker">POR QUE USAR A NEXORA</span><h2>Menos ruído na rotina.<br /><em>Mais espaço para avançar.</em></h2><p>Uma visão integrada ajuda a transformar informação dispersa em ação coordenada.</p></div>
        <div className="landing-benefit-grid">{benefits.map(({ icon: Icon, title, text }, index) => <motion.article className="landing-benefit-card" key={title} initial={prefersReducedMotion ? false : { opacity: 0, y: 22 }} whileInView={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: prefersReducedMotion ? 0 : 0.6, delay: prefersReducedMotion ? 0 : index * 0.1, ease: [0.22, 1, 0.36, 1] }} whileHover={prefersReducedMotion ? undefined : { y: -6, transition: { duration: 0.2 } }}><span className="landing-benefit-icon"><Icon size={21} /></span><span className="landing-card-number">0{index + 1}</span><h3>{title}</h3><p>{text}</p><span className="landing-card-line" /></motion.article>)}</div>
      </section>

      <section className="landing-purpose" id="objetivo">
        <div className="landing-purpose-art nexora-reveal"><div className="purpose-ring ring-a" /><div className="purpose-ring ring-b" /><span className="purpose-center"><Bot size={32} /></span><span className="purpose-node node-a"><Factory size={18} /></span><span className="purpose-node node-b"><Truck size={18} /></span><span className="purpose-node node-c"><UsersRound size={18} /></span></div>
        <div className="landing-purpose-copy nexora-reveal"><span className="landing-section-kicker">NOSSO OBJETIVO</span><h2>Conectar quem planeja com quem faz.</h2><p>Queremos tornar a gestão de operações complexas mais simples e próxima da realidade do campo. A Nexora existe para dar visibilidade ao trabalho, apoiar a colaboração e ajudar cada equipe a avançar com mais confiança.</p><div className="landing-purpose-note"><span /> Tecnologia a serviço de pessoas, projetos e resultados reais.</div></div>
      </section>

      <section className="landing-story" id="historia">
        <div className="landing-story-inner"><div className="landing-story-mark nexora-reveal"><img src={LOGO_URL} alt="Nexora" /><span>UMA HISTÓRIA QUE SEGUE EM MOVIMENTO</span></div><div className="landing-story-copy nexora-reveal"><span className="landing-section-kicker">NOSSA HISTÓRIA</span><h2>Uma necessidade concreta.<br /><em>Uma visão cada vez maior.</em></h2><p>A Nexora começou olhando de perto para um desafio específico: acompanhar projetos de instalação de silos e secadores de grãos, com suas equipes, prazos, materiais e etapas em campo.</p><p>Desse ponto de partida nasceu uma ideia mais ampla: reunir em uma só plataforma as informações que ajudam uma empresa a funcionar melhor. A Nexora continua evoluindo com esse propósito — aproximar a gestão do dia a dia e tornar cada etapa mais visível.</p></div></div>
      </section>

      <section className="landing-final-cta"><div className="landing-cta-orb" /><span className="landing-section-kicker">A PRÓXIMA ETAPA COMEÇA COM CLAREZA</span><h2>Vamos fazer sua operação avançar?</h2><p>Conheça o plano da Nexora e escolha como começar.</p><button className="landing-primary" onClick={onSelectPlans}>Selecionar planos <ArrowRight size={17} /></button><button className="landing-text-link" onClick={onRestricted}>Já tenho uma conta <ArrowRight size={15} /></button></section>
    </main>
    <footer className="landing-footer"><a className="landing-brand" href="#inicio"><img src={LOGO_URL} alt="Nexora" /></a><span>Gestão conectada ao campo.</span><a href="#inicio">Voltar ao início ↑</a><LegalLinks className="landing-legal-links" /><small>© {new Date().getFullYear()} Nexora</small></footer>
  </div>
}

function PublicPlansPage({ onBack, onSelect, onLogin }) {
  const features = ['Projetos e obras conectados à rotina de campo', 'Equipes, funcionários e documentos em um só lugar', 'Estoque, compras, equipamentos e financeiro integrados', 'Acesso para a equipe da empresa']
  return <div className="public-plans-page">
    <header className="public-plans-header"><button className="public-plans-back" onClick={onBack}>← Voltar à apresentação</button><img src={LOGO_URL} alt="Nexora" /><button className="public-plans-login" onClick={onLogin}>Já tenho conta</button></header>
    <main className="public-plans-main" id="main-content" tabIndex="-1"><div className="public-plans-intro"><span className="landing-section-kicker">PLANOS NEXORA</span><h1>Uma operação mais conectada começa aqui.</h1><p>Escolha seu plano, crie sua conta e finalize o pagamento com segurança pela Stripe.</p></div>
      <section className="public-plan-card"><div className="public-plan-copy"><span className="public-plan-tag">PLANO PARA SUA EMPRESA</span><h2>Nexora Pro</h2><p>As ferramentas de gestão da Nexora para aproximar escritório, obras e equipes.</p><ul>{features.map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul></div><div className="public-plan-purchase"><span className="public-plan-caption">Investimento mensal</span><div className="public-plan-price">R$ 749<span>,99</span></div><span className="public-plan-period">por empresa / mês</span><button className="landing-primary" onClick={onSelect}>Continuar para cadastro <ArrowRight size={17} /></button><small>Após o cadastro ou login, você será direcionado ao Checkout da Stripe.</small><div className="public-payment-methods"><span>PAGAMENTO SEGURO</span><div><b>Stripe</b></div></div></div></section>
      <div className="public-plan-note"><ShieldCheck size={17} /><p>O pagamento e a cobrança recorrente são processados pela Stripe. Os dados do cartão são informados somente na página segura de pagamento.</p></div>
      <p className="public-plan-existing">Já tem cadastro? <button onClick={onLogin}>Acesse sua conta</button></p>
    </main><footer className="public-plans-footer">© {new Date().getFullYear()} Nexora · Gestão conectada ao campo<LegalLinks className="public-legal-links" /></footer>
  </div>
}

function PublicCheckoutPage({ onBack, onContinue, onLogin }) {
  const [method, setMethod] = useState('CARTAO')
  const [card, setCard] = useState({ name: '', number: '', expiry: '', securityCode: '' })
  const [error, setError] = useState('')
  const cardNumber = card.number.replace(/\D/g, '')

  function updateCard(field, value) {
    if (field === 'number') value = (value.replace(/\D/g, '').slice(0, 16).match(/.{1,4}/g) || []).join(' ')
    if (field === 'expiry') value = value.replace(/\D/g, '').slice(0, 4).replace(/^(\d{2})(\d)/, '$1/$2')
    if (field === 'securityCode') value = value.replace(/\D/g, '').slice(0, 4)
    setCard((current) => ({ ...current, [field]: value }))
  }

  function continueToSignup(event) {
    event.preventDefault()
    setError('')
    if (method === 'CARTAO' && (!card.name.trim() || cardNumber.length !== 16 || !/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry) || card.securityCode.length < 3)) {
      setError('Preencha os campos do cartão de demonstração. Use somente dados fictícios.')
      return
    }
    setCard({ name: '', number: '', expiry: '', securityCode: '' })
    onContinue(method)
  }

  return <div className="public-plans-page">
    <header className="public-plans-header"><button className="public-plans-back" onClick={onBack}>← Voltar ao plano</button><img src={LOGO_URL} alt="Nexora" /><button className="public-plans-login" onClick={onLogin}>Já tenho conta</button></header>
    <main className="public-checkout-main" id="main-content" tabIndex="-1"><div className="public-plans-intro"><span className="landing-section-kicker">FINALIZAÇÃO DO PLANO</span><h1>Escolha como deseja pagar.</h1><p>Nexora Pro · R$ 749,99 por mês</p></div>
      <form className="public-checkout-card" onSubmit={continueToSignup}>
        <div className="public-checkout-methods" role="radiogroup" aria-label="Forma de pagamento">
          {[['CARTAO', 'Cartão'], ['PIX', 'PIX'], ['BOLETO', 'Boleto']].map(([value, label]) => <label className={`public-method-option ${method === value ? 'selected' : ''}`} key={value}><input type="radio" name="payment-method" value={value} checked={method === value} onChange={() => { setMethod(value); setError('') }} /><span>{label}</span></label>)}
        </div>
        {method === 'CARTAO' && <div className="public-card-fields"><div className="public-card-fields-heading"><CreditCard size={19} /><div><strong>Dados do cartão de demonstração</strong><span>Use somente informações fictícias. Estes campos não são enviados nem salvos.</span></div></div><label>Nome no cartão<input autoComplete="off" value={card.name} onChange={(event) => updateCard('name', event.target.value)} placeholder="Ex.: Cartão de Teste" /></label><label>Número do cartão<input autoComplete="off" inputMode="numeric" value={card.number} onChange={(event) => updateCard('number', event.target.value)} placeholder="0000 0000 0000 0000" /></label><div className="public-card-fields-row"><label>Validade<input autoComplete="off" inputMode="numeric" value={card.expiry} onChange={(event) => updateCard('expiry', event.target.value)} placeholder="MM/AA" /></label><label>Código de segurança<input autoComplete="off" inputMode="numeric" value={card.securityCode} onChange={(event) => updateCard('securityCode', event.target.value)} placeholder="CVV" /></label></div></div>}
        {method === 'PIX' && <div className="public-checkout-info"><strong>PIX demonstrativo</strong><p>O pagamento será apenas simulado depois do cadastro. Nenhuma transferência ou cobrança será feita.</p></div>}
        {method === 'BOLETO' && <div className="public-checkout-info"><strong>Boleto demonstrativo</strong><p>Nenhum boleto real será emitido. A aprovação será simulada depois do cadastro.</p></div>}
        {error && <p className="public-checkout-error" role="alert">{error}</p>}
        <div className="public-checkout-total"><span>Total mensal</span><strong>R$ 749,99</strong></div>
        <button className="landing-primary public-checkout-submit" type="submit">Continuar para cadastro <ArrowRight size={17} /></button>
        <p className="public-checkout-disclaimer"><ShieldCheck size={15} />Simulador de desenvolvimento. Não digite dados reais. Nenhuma informação de cartão é enviada, armazenada ou cobrada.</p>
      </form>
    </main><footer className="public-plans-footer">© {new Date().getFullYear()} Nexora · Gestão conectada ao campo<LegalLinks className="public-legal-links" /></footer>
  </div>
}

function GlobalPagination({ activeMenu }) { const keyByMenu = { Fornecedores: 'suppliers', Compras: 'purchases', Financeiro: 'finance', Equipamentos: 'equipment', 'Agenda de campo': 'agenda', Documentos: 'documents' }; const page = visualPageApi[keyByMenu[activeMenu]]; if (!page?.pagination?.totalPages || page.pagination.totalPages <= 1) return null; return <Pagination pagination={page.pagination} onPage={(nextPage) => page.onLoad({ page: nextPage })} /> }
function DataState({ message, action }) { return <div className="data-state panel"><p>{message}</p>{action}</div> }
function NexoraAIChat({ session, aiDraft, setAiDraft, aiMessages, setAiMessages, aiLoading, setAiLoading, aiError, setAiError }) {
  const [puterConnected, setPuterConnected] = useState(false)
  const [externalAiConsent, setExternalAiConsent] = useState(false)

  async function connectPuter() {
    if (!externalAiConsent) return setAiError('Marque a autorização de envio ao serviço externo para conectar o Puter.')
    setAiError('')
    try {
      await puter.auth.signIn()
      setPuterConnected(true)
    } catch (error) {
      setAiError(error.message || 'Não foi possível autenticar o Puter.')
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    if (!externalAiConsent) { setAiError('Para usar o assistente, autorize primeiro o envio da pergunta e do contexto ao serviço externo de IA.'); return }
    const trimmed = aiDraft.trim();
    if (!trimmed || aiLoading) return;
    setAiLoading(true); setAiError('');
    const nextMessages = [...aiMessages, { role: 'user', content: trimmed }];
    setAiMessages(nextMessages);
    setAiDraft('');

    try {
      const response = await fetch(`${API_URL}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ message: trimmed }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Não foi possível consultar o Nexora AI agora.')
      }
      let answer = payload.answer
      if (payload.provider === 'puter') {
        if (!puterConnected) throw new Error('Conecte sua conta Puter antes de consultar o Nexora AI.')
        const completion = await puter.ai.chat([
          { role: 'system', content: payload.prompt },
          { role: 'user', content: JSON.stringify({ question: trimmed, context: payload.context }) },
        ], { model: 'openai/gpt-5.5', temperature: 0.1, max_tokens: 300, normalize: true })
        const content = completion?.message?.content ?? completion?.content ?? completion?.text
        answer = Array.isArray(content) ? content.map((part) => part?.text || '').join('') : content
      }
      setAiMessages([...nextMessages, { role: 'assistant', content: answer || 'Não encontrei informação suficiente para responder.' }]);
    } catch (error) {
      setAiError(error.message || 'Não foi possível consultar o Nexora AI agora.')
      setAiMessages([...nextMessages, { role: 'assistant', content: error.message || 'Não foi possível consultar o Nexora AI agora.' }]);
    } finally {
      setAiLoading(false)
    }
  }

  return <><SectionHeading kicker="ASSISTENTE INTEGRADO" title="Nexora AI" description="Consultas de leitura. O envio ao provedor externo depende da sua autorização." action={<div className="ai-heading-actions"><button className="outline-button" onClick={connectPuter} disabled={puterConnected || !externalAiConsent}>{puterConnected ? 'Puter conectado' : 'Conectar Puter'}</button><button className="outline-button" onClick={() => { setAiMessages([]); setAiError(''); setAiDraft('') }}>Limpar conversa</button></div>} /><div className="panel ai-chat-panel"><div className="ai-chat-thread">{!aiMessages.length && <div className="ai-empty-state"><Bot size={28} /><p>O assistente pode responder sobre dados operacionais da empresa. Perguntas e contexto serão enviados ao Puter e ao modelo de IA configurado.</p></div>}{aiMessages.map((message, index) => <div key={`${message.role}-${index}`} className={`ai-message ${message.role}`}><strong>{message.role === 'user' ? 'Você' : 'Assistente'}</strong><p>{message.content}</p></div>)}{aiLoading && <div className="ai-message assistant"><strong>Assistente</strong><p>Consultando o contexto da empresa...</p></div>}</div>{aiError && <div className="form-error" role="alert">{aiError}</div>}<label className="ai-external-consent"><input type="checkbox" checked={externalAiConsent} onChange={(event) => setExternalAiConsent(event.target.checked)} /> <span>Autorizo o envio da pergunta e do contexto operacional necessário ao Puter e ao provedor/modelo de IA que ele utiliza, para gerar esta resposta. Não enviarei dados sensíveis ou informações sem autorização. <a href={legalPageHref('privacidade')} target="_blank" rel="noreferrer">Leia a Política de Privacidade</a>.</span></label><form className="ai-chat-form" onSubmit={submitQuestion}><textarea aria-label="Pergunta para o Nexora AI" value={aiDraft} onChange={(event) => setAiDraft(event.target.value)} placeholder="Pergunte sobre seu negócio..." rows={3} maxLength={500} /><div className="ai-chat-actions"><span>{aiDraft.length}/500</span><button className="blue-button" type="submit" disabled={aiLoading || !aiDraft.trim() || !externalAiConsent}>{aiLoading ? 'Consultando...' : 'Enviar'}</button></div></form></div></>
}
function AuthScreen({ view, setView, error, info, onLogin, onSignup }) {
  const login = view === 'login'
  const [signupMode, setSignupMode] = useState('create')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const { formRef, lookupState, lookupCurrentCnpj, onBlurCapture } = useBusinessAutofill()
  return <div className="auth-shell"><a className="skip-to-main" href="#auth-main">Pular para o formulário</a><div className="auth-visual"><img src={LOGO_URL} alt="Nexora" /><div className="visual-message"><span>GESTÃO QUE ACOMPANHA O CAMPO</span><h1>Mais controle.<br /><em>Mais colheita.</em></h1><p>Organize projetos, equipes e equipamentos em um só lugar.</p></div><div className="visual-footer"><span>nexora.app</span><span>Feito para quem constrói o agro.</span></div></div><div className="auth-panel" id="auth-main" tabIndex="-1"><div className="auth-mobile-brand"><img src={LOGO_URL} alt="Nexora" /></div><div className="auth-form-wrap"><div className="auth-kicker">{login ? 'BEM-VINDO DE VOLTA' : 'COMECE SUA JORNADA'}</div><h2>{login ? 'Acesse sua operação' : signupMode === 'create' ? 'Cadastre sua empresa' : 'Peça acesso à empresa'}</h2><p className="auth-intro">{login ? 'Entre para acompanhar suas obras em tempo real.' : signupMode === 'create' ? 'A primeira pessoa cadastrada será administradora da empresa.' : 'Seu pedido será analisado por um administrador da empresa.'}</p>{error && <div className="form-error">{error}</div>}{info && <div className="auth-success-message" role="status">{info}</div>}{login ? <form onSubmit={onLogin}><Field label="E-mail corporativo" name="email" type="email" placeholder="voce@empresa.com" /><Field label="Senha" name="password" type="password" placeholder="••••••••" /><div className="form-row"><label className="check-label"><input type="checkbox" /> Lembrar de mim</label><button type="button" className="link-button">Esqueci minha senha</button></div><button className="auth-button">Entrar no Nexora <ArrowRight size={17} /></button></form> : <><div className="auth-signup-modes"><button type="button" className={signupMode === 'create' ? 'active' : ''} onClick={() => { setSignupMode('create'); }} >Criar empresa</button><button type="button" className={signupMode === 'join' ? 'active' : ''} onClick={() => { setSignupMode('join'); }} >Solicitar acesso</button></div><form ref={formRef} onBlurCapture={(event) => { if (termsAccepted) onBlurCapture(event) }} onSubmit={onSignup}><input type="hidden" name="registrationType" value={signupMode === 'join' ? 'join' : 'create'} />{signupMode === 'create' ? <><div className="auth-form-section"><strong>Dados da empresa</strong><span>Identificação e endereço comercial</span></div><div className="form-grid"><Field label="Razão social" name="legal_name" placeholder="Ex.: Horizonte Armazenagem Ltda." /></div><div className="form-grid"><Field label="Nome fantasia" name="trade_name" placeholder="Ex.: Fazenda Horizonte" /><Field label="CNPJ" name="cnpj" placeholder="00.000.000/0000-00" inputMode="text" autoCapitalize="characters" maxLength={18} /><button type="button" className="lookup-button" disabled={!termsAccepted || lookupState.busy} onClick={() => { if (termsAccepted) lookupCurrentCnpj() }}>{lookupState.busy ? "Consultando…" : "Buscar dados"}</button></div>{lookupState.message && <p className={lookupState.error ? "lookup-message error" : "lookup-message"} role="status">{lookupState.message}</p>}<div className="form-grid"><Field label="E-mail comercial (opcional)" name="company_email" type="email" placeholder="contato@empresa.com.br" required={false} /><Field label="Telefone comercial (opcional)" name="company_phone" type="tel" placeholder="(00) 00000-0000" required={false} /></div><div className="form-grid"><Field label="Atividade principal (opcional)" name="segment" placeholder="Preenchida pela consulta do CNPJ" required={false} /><Field label="Site da empresa (opcional)" name="website" type="url" placeholder="https://empresa.com.br" required={false} /></div><div className="form-grid"><Field label="CEP" name="zip_code" placeholder="00000-000" inputMode="numeric" maxLength={9} /><Field label="Endereço" name="address" placeholder="Rua ou avenida" /></div><div className="form-grid"><Field label="Número" name="address_number" placeholder="Nº" /><Field label="Complemento (opcional)" name="complement" placeholder="Sala, bloco..." required={false} /></div><div className="form-grid"><Field label="Bairro" name="district" placeholder="Bairro" /><Field label="Município" name="city" placeholder="Cidade" /></div><Field label="UF" name="state" placeholder="GO" maxLength={2} /><div className="auth-form-section"><strong>Administrador da empresa</strong><span>Esta primeira conta terá controle administrativo</span></div><div className="form-grid"><Field label="Nome completo" name="userName" placeholder="Seu nome" /><Field label="E-mail de acesso" name="email" type="email" placeholder="voce@empresa.com.br" /></div><Field label="Senha (mínimo de 12 caracteres)" name="password" type="password" placeholder="Crie uma senha segura" minLength={12} maxLength={72} /></> : <><div className="auth-form-section"><strong>Dados para localizar a empresa</strong><span>A empresa precisa já estar cadastrada no Nexora</span></div><Field label="CNPJ da empresa" name="cnpj" placeholder="00.000.000/0000-00" inputMode="text" autoCapitalize="characters" maxLength={18} /><div className="auth-form-section"><strong>Seus dados</strong><span>A empresa verá essas informações ao analisar o pedido</span></div><div className="form-grid"><Field label="Nome completo" name="userName" placeholder="Seu nome" /><Field label="E-mail de acesso" name="email" type="email" placeholder="voce@empresa.com.br" /></div><div className="form-grid"><Field label="Telefone (opcional)" name="phone" type="tel" placeholder="(00) 00000-0000" required={false} /><Field label="Cargo / função (opcional)" name="job_title" placeholder="Ex.: Comprador" required={false} /></div><Field label="Setor (opcional)" name="department" placeholder="Ex.: Suprimentos" required={false} /><Field label="Crie uma senha (mínimo de 12 caracteres)" name="password" type="password" placeholder="Após a aprovação, use esta senha para entrar" minLength={12} maxLength={72} /></>}<label className="auth-terms-accept"><input type="checkbox" name="termsAccepted" required checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} /><span>Li e aceito os <a href={legalPageHref('termos')} target="_blank" rel="noreferrer">Termos de Serviço</a>, a <a href={legalPageHref('privacidade')} target="_blank" rel="noreferrer">Política de Privacidade</a>, o <a href={legalPageHref('cookies')} target="_blank" rel="noreferrer">Aviso de Cookies</a> e a <a href={legalPageHref('reembolso')} target="_blank" rel="noreferrer">Política de Cancelamento e Reembolso</a>.</span></label><button className="auth-button">{signupMode === 'create' ? 'Criar empresa e continuar' : 'Enviar pedido de acesso'} <ArrowRight size={17} /></button></form></>}<p className="auth-switch">{login ? 'Ainda não tem uma conta?' : 'Já possui uma conta?'} <button className="link-button" onClick={() => setView(login ? 'signup' : 'login')}>{login ? 'Cadastre sua empresa ou solicite acesso' : 'Entrar agora'}</button></p><LegalLinks className="auth-legal-links" /></div></div></div>
}

function Field({ label, ...props }) { return <label className="field"><span>{label}</span><input required {...props} /></label> }
function SectionHeading({ kicker, title, description, action }) { return <section className="section-heading"><div><span className="section-kicker">{kicker}</span><h1>{title}</h1><p>{description}</p></div>{action}</section> }
function Overview({ projects, liveStats, onNavigate }) { const dashboard = liveStats || {}; const stats = dashboard.stats || []; const iconMap = { Factory, Truck, Warehouse, ClipboardList, Wrench }; const operational = dashboard.operational || {}; const financial = dashboard.financial; return <><SectionHeading kicker="DADOS DA OPERAÇÃO" title="Visão geral" description="Indicadores carregados da empresa autenticada." /><div className="metric-grid">{stats.map((stat) => <Metric key={stat.label} icon={iconMap[stat.icon] || ClipboardList} label={stat.label} value={stat.value} detail={stat.detail} color={stat.tone === 'purple' ? 'sky' : stat.tone} />)}</div>{financial && <div className="metric-grid three"><Metric icon={WalletCards} label="A pagar" value={`R$ ${financial.payable.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} detail="Contas pendentes" color="amber" /><Metric icon={ReceiptText} label="A receber" value={`R$ ${financial.receivable.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} detail="Receitas pendentes" color="blue" /><Metric icon={BarChart3} label="Saldo previsto" value={`R$ ${financial.projectedBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`} detail="Receber menos pagar" color="green" /></div>}{!stats.length && <DataState message="Não há indicadores cadastrados." />}<div className="dashboard-grid"><div className="panel"><PanelHeading title="Projetos em andamento" subtitle="Dados reais da API" action={<button className="quiet-button" onClick={() => onNavigate('Projetos e obras')}>Ver todos <ArrowRight size={14} /></button>} /><ProjectTable projects={projects} /></div><div className="panel agenda-card"><PanelHeading title="Agenda de campo" subtitle={`${operational.upcomingActivities?.length || 0} próximas atividades`} action={<button className="circle-button" onClick={() => onNavigate('Agenda de campo')}><Plus size={16} /></button>} />{operational.upcomingActivities?.length ? operational.upcomingActivities.map((activity) => <AgendaItem key={activity.id} time={activity.starts_at} title={activity.title} company={activity.type || 'Atividade'} color="blue" />) : <DataState message="Não há atividades próximas." />}</div></div><div className="dashboard-grid lower"><div className="panel"><PanelHeading title="Alertas operacionais" subtitle="Somente dados reais" />{operational.overdueProjects || operational.pendingTasks || operational.criticalStock?.length ? <div className="module-list"><div className="module-row"><div><b>Projetos atrasados</b><small>{operational.overdueProjects || 0} projeto(s)</small></div></div><div className="module-row"><div><b>Tarefas pendentes</b><small>{operational.pendingTasks || 0} tarefa(s)</small></div></div><div className="module-row"><div><b>Estoque crítico</b><small>{operational.criticalStock?.length || 0} item(ns)</small></div></div></div> : <DataState message="Nenhum alerta operacional." />}</div><div className="panel"><PanelHeading title="Pendências recentes" subtitle="Compras e manutenção" />{operational.pendingPurchases?.length || operational.upcomingMaintenance?.length ? <div className="module-list">{(operational.pendingPurchases || []).slice(0, 3).map((item) => <div className="module-row" key={`purchase-${item.id}`}><div><b>{item.justification || 'Compra pendente'}</b><small>Compra · {item.status}</small></div></div>)}{(operational.upcomingMaintenance || []).slice(0, 3).map((item) => <div className="module-row" key={`maintenance-${item.id}`}><div><b>{item.equipment_name}</b><small>Manutenção · {item.scheduled_at || item.status}</small></div></div>)}</div> : <DataState message="Nenhuma pendência recente." />}</div></div></> }
function Metric({ icon, label, value, detail, color }) { const Icon = typeof icon === 'string' ? iconComponents[icon] || ClipboardList : icon || ClipboardList; return <article className="metric"><div className={`metric-icon ${color}`}><Icon size={18} /></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></article> }
function PanelHeading({ title, subtitle, action }) { return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action}</div> }
function ProjectTable({ projects, onEdit }) { return <div className="table-scroll"><table><thead><tr><th>OBRA / CONTRATANTE</th><th>PROGRESSO</th><th>STATUS</th><th>ENTREGA</th>{onEdit && <th />}</tr></thead><tbody>{projects.map((project) => <tr key={project.code}><td><div className="project-name"><span className={`project-icon ${project.tone}`}><Factory size={15} /></span><span><b>{project.name}</b><small>{project.code} · {project.location}</small></span></div></td><td><div className="progress"><span><i style={{ width: `${project.progress}%` }} /></span>{project.progress}%</div></td><td><em className={`status ${project.tone}`}>{project.status}</em></td><td>{project.due}</td>{onEdit && <td><button className="table-action" onClick={() => onEdit(project)}>Editar</button></td>}</tr>)}</tbody></table>{!projects.length && <div className="empty">Nenhum projeto encontrado.</div>}</div> }
function AgendaItem({ time, title, company, color }) { return <div className="agenda-item"><time>{time}</time><div><b>{title}</b><small>{company}</small></div><i className={color} /></div> }
function StockPage({ supplies, projects, pagination, onLoad, onNew, onNewRequest, notify }) { pagination ||= visualPageApi.stock.pagination; onLoad ||= visualPageApi.stock.onLoad; const [search, setSearch] = useState(''); function filter(event) { event.preventDefault(); onLoad({ search, page: 1 }) } return <><SectionHeading kicker="CONTROLE DE MATERIAIS" title="Estoque" description="Visibilidade do que está disponível e do que precisa ser reposto." action={<div className="row-actions"><button className="outline-button" onClick={onNewRequest}><Plus size={16} /> Nova solicitação</button><button className="blue-button" onClick={onNew}><Plus size={17} /> Novo registro</button></div>} /><div className="metric-grid three"><Metric icon={Package} label="Itens cadastrados" value={String(pagination?.total || supplies.length)} detail="Saldo vindo da API" color="blue" /><Metric icon={Warehouse} label="Reservas" value="-" detail="Consulte movimentações" color="sky" /><Metric icon={Bell} label="Alertas" value="-" detail="Sem indicador disponível" color="amber" /></div><form className="filter-bar panel" onSubmit={filter}><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por produto ou SKU" /></label><button className="outline-button">Filtrar</button></form><div className="page-panel panel inventory"><PanelHeading title="Visão do estoque" subtitle="Posição atual por item e obra de destino" action={<button className="outline-button" onClick={() => notify('Relatório de estoque ainda não está conectado.')}>Exportar relatório</button>} /><table><thead><tr><th>INSUMO</th><th>CATEGORIA</th><th>OBRA DE DESTINO</th><th>DISPONÍVEL</th><th>SITUAÇÃO</th></tr></thead><tbody>{supplies.map((item, index) => <tr key={`${item.name}-${index}`}><td><b>{item.name}</b></td><td>{item.category}</td><td>{projects.find((project) => project.id === item.project_id)?.name || 'Estoque central'}</td><td>{item.amount}</td><td><em className={`status ${item.tone}`}>{item.status}</em></td></tr>)}</tbody></table>{!supplies.length && <div className="empty">Não há dados cadastrados.</div>}<Pagination pagination={pagination} onPage={(page) => onLoad({ search, page })} /></div></> }
function AgendaPage({ activities, onCreate, onEdit, onDelete, notify }) { const [modal, setModal] = useState(null); return <><SectionHeading kicker="PLANEJAMENTO DE CAMPO" title="Agenda de campo" description="Coordene visitas, medições e inspeções da sua equipe." action={<button className="blue-button" onClick={() => setModal({})}><Plus size={17} /> Nova atividade</button>} /><div className="calendar-layout"><div className="panel calendar-panel"><div className="calendar-header"><button onClick={() => notify('Mês anterior')}>‹</button><strong>Setembro 2026</strong><button onClick={() => notify('Próximo mês')}>›</button></div><div className="weekdays">{['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{Array.from({ length: 30 }, (_, index) => <button className={index + 1 === 21 ? 'today' : ''} key={index}>{index + 1}</button>)}</div></div><div className="panel day-agenda"><PanelHeading title="Atividades agendadas" subtitle={`${activities.length} eventos persistidos`} />{activities.map((activity, index) => <div className="agenda-record" key={activity.id}><AgendaItem time={activity.starts_at || '--:--'} title={activity.title} company={activity.type || 'Atividade de campo'} color={['blue', 'amber', 'green'][index % 3]} /><div className="row-actions"><button className="table-action" onClick={() => setModal(activity)}>Editar</button><button className="table-action danger" onClick={() => onDelete(activity)}>Excluir</button></div></div>)}{!activities.length && <div className="empty">Nenhuma atividade cadastrada.</div>}</div></div>{modal && <ActivityModal activity={modal.id ? modal : null} onClose={() => setModal(null)} onCreate={async (data) => { const saved = modal.id ? await onEdit(modal, data) : await onCreate(data); if (saved) setModal(null) }} />}</> }
function ActivityModal({ activity, onClose, onCreate }) { const value = (field) => activity?.[field] || ''; return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onCreate(Object.fromEntries(form.entries())) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">AGENDA DE CAMPO</span><h2>{activity ? 'Editar atividade' : 'Nova atividade'}</h2><p>Crie um evento persistente para sua equipe.</p><Field label="Título" name="title" defaultValue={value('title')} placeholder="Visita técnica" /><div className="form-grid"><label className="field"><span>Tipo</span><select name="type" defaultValue={value('type') || 'Visita técnica'}><option>Visita técnica</option><option>Reunião</option><option>Inspeção</option><option>Entrega</option><option>Instalação</option><option>Manutenção</option><option>Vistoria</option></select></label><Field label="Data e hora inicial" name="starts_at" type="datetime-local" defaultValue={value('starts_at')} /></div><div className="form-grid"><Field label="Responsável" name="responsible" defaultValue={value('responsible')} placeholder="Responsável" /><Field label="Local" name="location" defaultValue={value('location')} placeholder="Local do evento" /></div><label className="field"><span>Descrição</span><textarea name="description" defaultValue={value('description')} placeholder="Detalhes da atividade" /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Salvar atividade</button></div></form></div> }
function EquipmentPage({ equipments, maintenances, onCreate, onEdit, onDelete, onMaintenanceCreate, onMaintenanceEdit, onMaintenanceDelete }) { const [modal, setModal] = useState(null); const [maintenanceModal, setMaintenanceModal] = useState(null); return <><SectionHeading kicker="ATIVOS E MÁQUINAS" title="Equipamentos" description="Controle máquinas, localização, responsáveis e manutenção." action={<button className="blue-button" onClick={() => setModal({})}><Plus size={17} /> Novo equipamento</button>} /><div className="metric-grid three"><Metric icon={Wrench} label="Equipamentos cadastrados" value={String(equipments.length)} detail="Dados reais da empresa" color="blue" /><Metric icon={CalendarDays} label="Manutenções em aberto" value={String(maintenances.filter((item) => item.status !== 'CONCLUIDA' && item.status !== 'CANCELADA').length)} detail="Acompanhe os prazos" color="amber" /><Metric icon={Factory} label="Em operação" value={String(equipments.filter((item) => item.status !== 'INATIVO').length)} detail="Disponíveis ou em campo" color="green" /></div><div className="page-panel panel"><PanelHeading title="Frota e equipamentos" subtitle="Ativos persistidos no banco" action={<button className="outline-button" onClick={() => setMaintenanceModal({})}>Nova manutenção</button>} /><div className="table-scroll"><table><thead><tr><th>CÓDIGO</th><th>EQUIPAMENTO</th><th>TIPO</th><th>PROJETO</th><th>STATUS</th><th /></tr></thead><tbody>{equipments.map((equipment) => <tr key={equipment.id}><td><b>{equipment.code}</b></td><td>{equipment.name}<small>{equipment.brand || 'Marca não informada'} {equipment.model || ''}</small></td><td>{equipment.type || '-'}</td><td>{equipment.project_id || 'Não alocado'}</td><td><em className="status green">{equipment.status}</em></td><td><div className="row-actions"><button className="table-action" onClick={() => setModal(equipment)}>Editar</button><button className="table-action danger" onClick={() => onDelete(equipment)}>Excluir</button></div></td></tr>)}</tbody></table>{!equipments.length && <div className="empty">Nenhum equipamento cadastrado.</div>}</div></div><div className="page-panel panel maintenance-panel"><PanelHeading title="Histórico de manutenção" subtitle={`${maintenances.length} registros persistidos`} />{maintenances.map((maintenance) => <div className="module-row" key={maintenance.id}><span className="module-row-icon amber"><Wrench size={16} /></span><div><b>{maintenance.equipment_name || maintenance.equipment_id}</b><small>{maintenance.type} · {maintenance.description}</small></div><em className={`status ${maintenance.status === 'CONCLUIDA' ? 'green' : 'amber'}`}>{maintenance.status}</em><button className="table-action" onClick={() => setMaintenanceModal(maintenance)}>Editar</button><button className="table-action danger" onClick={() => onMaintenanceDelete(maintenance)}>Cancelar</button></div>)}{!maintenances.length && <div className="empty">Nenhuma manutenção cadastrada.</div>}</div>{modal && <EquipmentModal equipment={modal.id ? modal : null} onClose={() => setModal(null)} onCreate={async (data) => { const saved = modal.id ? await onEdit(modal, data) : await onCreate(data); if (saved) setModal(null) }} />}{maintenanceModal && <MaintenanceModal maintenance={maintenanceModal.id ? maintenanceModal : null} equipments={equipments} onClose={() => setMaintenanceModal(null)} onCreate={(data) => { if (maintenanceModal.id) onMaintenanceEdit(maintenanceModal, data); else onMaintenanceCreate(data); setMaintenanceModal(null) }} />}</> }
function EquipmentModal({ equipment, onClose, onCreate }) { const value = (field) => equipment?.[field] || ''; return <div className="modal-layer" onClick={onClose}><form className="modal-card supplier-modal" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onCreate(Object.fromEntries(form.entries())) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">{equipment ? 'EDITAR EQUIPAMENTO' : 'NOVO EQUIPAMENTO'}</span><h2>{equipment ? 'Atualize a máquina' : 'Cadastre uma máquina'}</h2><p>Registre o ativo para acompanhar operação e manutenção.</p><div className="form-grid"><Field label="Código" name="code" defaultValue={value('code')} placeholder="EQ-001" /><Field label="Nome" name="name" defaultValue={value('name')} placeholder="Máquina de solda" /></div><div className="form-grid"><Field label="Tipo" name="type" defaultValue={value('type')} placeholder="Solda / transporte" /><Field label="Marca" name="brand" defaultValue={value('brand')} placeholder="Marca" /></div><div className="form-grid"><Field label="Modelo" name="model" defaultValue={value('model')} placeholder="Modelo" /><Field label="Número de série" name="serial_number" defaultValue={value('serial_number')} placeholder="Número de série" /></div><div className="form-grid"><Field label="Ano" name="year" type="number" defaultValue={value('year')} /><Field label="Valor" name="value" type="number" step="0.01" defaultValue={value('value')} /></div><div className="form-grid"><Field label="Localização" name="location" defaultValue={value('location')} placeholder="Almoxarifado" /><Field label="Responsável" name="responsible" defaultValue={value('responsible')} placeholder="Responsável" /></div><label className="field"><span>Observações</span><textarea name="notes" defaultValue={value('notes')} /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Salvar equipamento</button></div></form></div> }
function MaintenanceModal({ maintenance, equipments, onClose, onCreate }) { const value = (field) => maintenance?.[field] || ''; return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onCreate(Object.fromEntries(form.entries())) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">MANUTENÇÃO</span><h2>{maintenance ? 'Editar manutenção' : 'Nova manutenção'}</h2><p>Registre o serviço e mantenha o histórico do equipamento.</p><label className="field"><span>Equipamento</span><select name="equipment_id" defaultValue={value('equipment_id')} required><option value="">Selecione</option>{equipments.map((equipment) => <option key={equipment.id} value={equipment.id}>{equipment.code} · {equipment.name}</option>)}</select></label><div className="form-grid"><label className="field"><span>Tipo</span><select name="type" defaultValue={value('type') || 'PREVENTIVA'}><option>PREVENTIVA</option><option>CORRETIVA</option><option>INSPEÇÃO</option></select></label><label className="field"><span>Status</span><select name="status" defaultValue={value('status') || 'AGENDADA'}><option>AGENDADA</option><option>EM_ANDAMENTO</option><option>CONCLUIDA</option><option>CANCELADA</option></select></label></div><div className="form-grid"><Field label="Data prevista" name="scheduled_at" type="date" defaultValue={value('scheduled_at')} /><Field label="Próxima manutenção" name="next_due_at" type="date" defaultValue={value('next_due_at')} /></div><div className="form-grid"><Field label="Responsável" name="responsible" defaultValue={value('responsible')} /><Field label="Fornecedor / oficina" name="supplier" defaultValue={value('supplier')} /></div><div className="form-grid"><Field label="Custo" name="cost" type="number" step="0.01" defaultValue={value('cost')} /><Field label="Horímetro" name="horometer" type="number" step="0.1" defaultValue={value('horometer')} /></div><Field label="Descrição" name="description" defaultValue={value('description')} placeholder="Serviço realizado ou previsto" /><label className="field"><span>Observações</span><textarea name="observations" defaultValue={value('observations')} /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Salvar manutenção</button></div></form></div> }
function DocumentsPage({ scope, session, documents, onUpload, onDownload, onArchive, onDelete, onRename, notify, can, projects = [], onPortalVisibility }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [folders, setFolders] = useState([])
  const [folderId, setFolderId] = useState('')
  const [folderModal, setFolderModal] = useState(false)
  const [selectedFile, setSelectedFile] = useState('')
  const isContracts = scope === 'contracts'
  useEffect(() => { fetch(`${API_URL}/document-folders?scope=${scope}`, { headers: { Authorization: `Bearer ${session.token}` } }).then((response) => response.ok ? response.json() : []).then(setFolders).catch(() => setFolders([])); setFolderId('') }, [scope, session.token])
  const filtered = documents.filter((item) => `${item.name} ${item.category || ''}`.toLowerCase().includes(search.toLowerCase()) && (!category || item.category === category) && (!folderId || item.folder_id === folderId))
  function upload(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const file = form.get('file')
    if (!file?.name) return notify('Selecione um arquivo.')
    if (isContracts && !file.name.toLowerCase().endsWith('.pdf')) return notify('Anexe o contrato em PDF.')
    form.set('scope', scope)
    if (folderId) form.set('folder_id', folderId)
    onUpload(form)
    event.currentTarget.reset()
    setSelectedFile('')
  }
  async function saveFolder(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    if (!name) return
    const response = await fetch(`${API_URL}/document-folders`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ name, scope, parent_id: folderId || null }) })
    if (!response.ok) return notify('Não foi possível criar a pasta.')
    const folder = await response.json()
    setFolders((current) => [...current, folder])
    setFolderId(folder.id)
    setFolderModal(false)
    notify('Pasta criada dentro do Nexora.')
  }
  return <>
    <SectionHeading kicker={isContracts ? 'GESTÃO COMERCIAL' : 'CENTRAL DE DOCUMENTOS'} title={isContracts ? 'Contratos' : 'Documentos da empresa'} description={isContracts ? 'Organize e anexe contratos em PDF em pastas.' : 'Documentos institucionais da empresa, como cartão CNPJ e certidões.'} action={<button type="button" className="outline-button" onClick={() => setFolderModal(true)}><FolderPlus size={16} /> Nova pasta</button>} />
    <form className="document-upload-panel panel" onSubmit={upload}>
      <div className="document-upload-intro"><span className="document-icon"><FileText size={20} /></span><div><strong>{isContracts ? 'Anexar contrato' : 'Anexar documento da empresa'}</strong><small>{isContracts ? 'Envie arquivos PDF e escolha a pasta de destino.' : 'PDF, imagens e documentos da empresa em um só lugar.'}</small></div></div>
      <div className="document-upload-fields"><label className="document-file-select"><input name="file" type="file" accept={isContracts ? '.pdf,application/pdf' : '.pdf,.png,.jpg,.jpeg,.xlsx,.docx'} onChange={(event) => setSelectedFile(event.target.files?.[0]?.name || '')} /><span>Selecionar arquivo</span><small>{selectedFile || 'Nenhum arquivo selecionado'}</small></label><label className="field"><span>{isContracts ? 'Descrição (opcional)' : 'Categoria (opcional)'}</span><input name="category" placeholder={isContracts ? 'Ex.: Contrato de prestação' : 'Ex.: Certidões'} /></label><button className="blue-button"><Plus size={17} /> Anexar</button></div>
      {folderId && <div className="document-upload-destination">Salvando em: <b>{folders.find((folder) => folder.id === folderId)?.name || 'Pasta selecionada'}</b></div>}
    </form>
    <div className="filter-bar panel"><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isContracts ? 'Buscar contrato' : 'Buscar documento'} /></label><select className="filter-input" value={folderId} onChange={(event) => setFolderId(event.target.value)}><option value="">Todas as pastas</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select>{!isContracts && <select className="filter-input" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Todas as categorias</option><option>Documentos da empresa</option><option>Certidões</option><option>Comprovantes</option><option>Certificados</option></select>}</div>
    <div className="document-folder-grid">{folders.map((folder) => <button type="button" key={folder.id} className={`document-folder-card ${folderId === folder.id ? 'selected' : ''}`} onClick={() => setFolderId(folderId === folder.id ? '' : folder.id)}><FolderPlus size={18} /><span>{folder.name}</span><small>{documents.filter((item) => item.folder_id === folder.id).length} arquivo(s)</small></button>)}</div>
    <div className="document-grid">{filtered.map((item) => <article className="document-card" key={item.id}><div className="document-icon"><FileText size={21} /></div><div><h3>{item.name}</h3><p>{item.category || (isContracts ? 'Contrato PDF' : 'Documento da empresa')} · {Math.ceil((item.size || 0) / 1024)} KB</p></div><div className="document-actions"><button onClick={() => onDownload(item)}>Baixar</button><button onClick={() => onRename(item, window.prompt('Novo nome', item.name) || item.name)}>Renomear</button><button onClick={() => onArchive(item)}>Arquivar</button><button onClick={() => onDelete(item)}>Excluir</button></div>{['ADMINISTRADOR', 'DIRETOR', 'GERENTE', 'GESTOR', 'SUPERVISOR'].includes(session?.role) && <div className="document-portal-release">{item.portal_visible ? <><small>Liberado em: {projects.find((project) => project.id === item.portal_project_id)?.name || 'obra'}</small><button className="table-action danger" onClick={() => onPortalVisibility(item, null, false)}>Remover do portal</button></> : <><select aria-label={`Obra para liberar ${item.name}`} defaultValue="" onChange={(event) => event.target.value && onPortalVisibility(item, event.target.value, true)}><option value="">Escolha uma obra</option>{projects.filter((project) => project.client_id).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select><small>Não liberado no portal</small></>}</div>}</article>)}{!filtered.length && <div className="empty panel">{isContracts ? 'Nenhum contrato encontrado.' : 'Nenhum documento encontrado.'}</div>}</div>
    {folderModal && <div className="modal-layer" onClick={() => setFolderModal(false)}><form className="modal-card employee-small-modal" onClick={(event) => event.stopPropagation()} onSubmit={saveFolder}><button type="button" className="modal-x" onClick={() => setFolderModal(false)}><X size={18} /></button><span className="section-kicker">ORGANIZAÇÃO DE ARQUIVOS</span><h2>Nova pasta</h2><p>{folderId ? `A pasta será criada dentro de “${folders.find((folder) => folder.id === folderId)?.name || 'pasta selecionada'}”.` : 'Crie uma pasta para organizar seus arquivos.'}</p><label className="field"><span>Nome da pasta</span><input name="name" maxLength={120} autoFocus required placeholder="Ex.: Certidões" /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={() => setFolderModal(false)}>Cancelar</button><button className="blue-button">Criar pasta</button></div></form></div>}
  </>
}

function ClientsPage({ clients, pagination, onLoad, onSave, onArchive, can }) {
  pagination ||= visualPageApi.clients.pagination
  onLoad ||= visualPageApi.clients.onLoad
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('')
  const [modal, setModal] = useState(null)
  function filter(event) { event.preventDefault(); onLoad({ search, city, page: 1 }) }
  return <><SectionHeading kicker="RELACIONAMENTO" title="Clientes" description="Empresas e pessoas que fazem parte da sua operação." action={can('clients', 'create') && <button className="blue-button" onClick={() => setModal({})}><Plus size={17} /> Novo cliente</button>} />
    <form className="filter-bar panel" onSubmit={filter}><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cliente ou documento" /></label><input className="filter-input" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Cidade" /><button className="outline-button">Filtrar</button></form>
    <div className="client-grid">{clients.map((client) => <article className="client-card" key={client.id}><div className="client-logo">{(client.trade_name || client.legal_name).split(' ').map((word) => word[0]).join('').slice(0, 2)}</div><h3>{client.trade_name || client.legal_name}</h3><p>{client.city || 'Cidade não informada'}{client.state ? ` / ${client.state}` : ''}</p><small>{client.document || 'Documento não informado'}</small><div className="row-actions">{can('clients', 'edit') && <button className="table-action" onClick={() => setModal(client)}>Editar</button>}{can('clients', 'archive') && <button className="table-action danger" onClick={() => onArchive(client)}>Arquivar</button>}</div></article>)}{!clients.length && <div className="empty panel">Não há dados cadastrados.</div>}</div>
    <Pagination pagination={pagination} onPage={(page) => onLoad({ search, city, page })} />{modal && <ClientModal client={modal.id ? modal : null} onClose={() => setModal(null)} onSave={(data) => { onSave(data, modal.id); setModal(null) }} />}</>
}

function ClientPortalAccessPage({ clients, pagination, onLoad, session }) {
  const [search, setSearch] = useState('')
  const [selectedClient, setSelectedClient] = useState(null)
  function filter(event) { event.preventDefault(); onLoad({ search, page: 1 }) }
  return <>
    <SectionHeading kicker="GESTÃO DA EMPRESA" title="Portal do cliente" description="A empresa assinante controla os acessos externos dos clientes cadastrados." />
    <div className="panel client-portal-access-intro"><ShieldCheck size={20} /><p>Selecione um cliente da sua empresa para criar ou administrar o acesso. Somente o administrador da conta pode gerenciar esses perfis.</p></div>
    <form className="filter-bar panel" onSubmit={filter}><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar contratante por nome ou CNPJ" /></label><button className="outline-button">Buscar</button></form>
    <div className="page-panel panel"><div className="table-scroll"><table><thead><tr><th>CONTRATANTE</th><th>CNPJ / CPF</th><th>CONTATO</th><th>CIDADE</th><th /></tr></thead><tbody>{clients.map((client) => <tr key={client.id}><td><b>{client.trade_name || client.legal_name}</b><small>{client.legal_name}</small></td><td>{client.document || 'Não informado'}</td><td>{client.email || client.phone || 'Não informado'}</td><td>{[client.city, client.state].filter(Boolean).join(' / ') || 'Não informada'}</td><td><button className="table-action" onClick={() => setSelectedClient(client)}>Gerenciar acesso</button></td></tr>)}</tbody></table>{!clients.length && <div className="empty">Nenhum contratante cadastrado. Cadastre a empresa em Clientes antes de criar o acesso.</div>}</div><Pagination pagination={pagination} onPage={(page) => onLoad({ search, page })} /></div>
    {selectedClient && <ClientPortalUsersModal client={selectedClient} session={session} onClose={() => setSelectedClient(null)} />}
  </>
}

function ProjectModal({ project, clients = [], onClose, onCreate }) { const value = (field, fallback = '') => project?.[field] ?? fallback; return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onCreate({ id: project?.id, code: form.get('code'), name: form.get('name'), client_id: form.get('client_id') || null, contractorDocument: form.get('contractorDocument'), location: form.get('location'), startDate: form.get('startDate'), endDate: form.get('endDate'), progress: Number(form.get('progress') || 0), status: form.get('status') }) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">GESTÃO DE OBRAS</span><h2>{project ? 'Editar obra' : 'Nova obra'}</h2><Field label="Nome da obra" name="name" defaultValue={value('name')} required placeholder="Nome do projeto" /><div className="form-grid"><Field label="Código" name="code" required={false} defaultValue={value('code')} placeholder="Gerado automaticamente se vazio" /><Field label="Contratante CPF/CNPJ" name="contractorDocument" required={false} defaultValue={value('contractorDocument')} /></div><label className="field"><span>Cliente do portal</span><select name="client_id" defaultValue={value('client_id')}><option value="">Sem cliente vinculado</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.trade_name || client.legal_name}</option>)}</select></label><Field label="Local da obra" name="location" required={false} defaultValue={value('location')} placeholder="Endereço ou referência" /><div className="form-grid"><Field label="Data de início" name="startDate" type="date" required={false} defaultValue={value('startDate')} /><Field label="Previsão de entrega" name="endDate" type="date" required={false} defaultValue={value('endDate')} /></div><div className="form-grid"><Field label="Progresso (%)" name="progress" type="number" min="0" max="100" defaultValue={value('progress', 0)} /><label className="field"><span>Status</span><select name="status" defaultValue={value('status', 'PLANEJAMENTO')}><option value="PLANEJAMENTO">PLANEJAMENTO</option><option value="EM_EXECUCAO">EM_EXECUCAO</option><option value="EM_MONTAGEM">EM_MONTAGEM</option><option value="FINALIZADO">FINALIZADO</option><option value="CANCELADO">CANCELADO</option></select></label></div><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">{project ? 'Salvar alterações' : 'Criar obra'}</button></div></form></div> }

function ClientModal({ client, onClose, onSave }) { const value = (field) => client?.[field] || ''; return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onSave(Object.fromEntries(form.entries())) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">{client ? 'EDITAR CLIENTE' : 'NOVO CLIENTE'}</span><h2>{client ? 'Atualize o cliente' : 'Cadastre um cliente'}</h2><Field label="Razão social" name="legal_name" defaultValue={value('legal_name')} placeholder="Razão social" /><Field label="Nome fantasia" name="trade_name" defaultValue={value('trade_name')} placeholder="Nome fantasia" /><div className="form-grid"><Field label="CPF/CNPJ" name="document" defaultValue={value('document')} /><Field label="E-mail" name="email" type="email" defaultValue={value('email')} /></div><div className="form-grid"><Field label="Telefone" name="phone" defaultValue={value('phone')} /><Field label="Cidade" name="city" defaultValue={value('city')} /></div><label className="field"><span>Estado</span><select name="state" defaultValue={value('state') || 'GO'}>{BRAZIL_STATES.map((state) => <option key={state}>{state}</option>)}</select></label><label className="field"><span>Observações</span><textarea name="notes" defaultValue={value('notes')} /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Salvar cliente</button></div></form></div> }

function ClientPortalUsersModal({ client, session, onClose }) {
  const [users, setUsers] = useState([]); const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false)
  const headers = { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' }
  async function load() { const response = await fetch(`${API_URL}/clients/${client.id}/portal-users`, { headers }); const data = await response.json().catch(() => []); if (!response.ok) throw new Error(data.error || 'Não foi possível consultar os acessos.'); setUsers(data) }
  useEffect(() => { load().catch((e) => setError(e.message)) }, [client.id])
  async function create(event) { event.preventDefault(); const form = event.currentTarget; setBusy(true); setError(''); const data = Object.fromEntries(new FormData(form)); try { const response = await fetch(`${API_URL}/clients/${client.id}/portal-users`, { method: 'POST', headers, body: JSON.stringify(data) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); form.reset(); await load() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  async function toggle(user) { const status = user.status === 'ATIVO' ? 'INATIVO' : 'ATIVO'; try { const response = await fetch(`${API_URL}/clients/${client.id}/portal-users/${user.id}`, { method: 'PATCH', headers, body: JSON.stringify({ status }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setUsers((current) => current.map((row) => row.id === user.id ? result : row)) } catch (e) { setError(e.message) } }
  async function resetPassword(user) { const password = window.prompt(`Nova senha para ${user.name} (mínimo 12 caracteres):`); if (password === null) return; try { const response = await fetch(`${API_URL}/clients/${client.id}/portal-users/${user.id}`, { method: 'PATCH', headers, body: JSON.stringify({ status: user.status, password }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setMessage('Senha atualizada. Compartilhe a nova senha com o contato por um canal seguro.') } catch (e) { setError(e.message) } }
  return <div className="modal-layer" onClick={onClose}><div className="modal-card" onClick={(event) => event.stopPropagation()}><button className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">PORTAL EXTERNO</span><h2>Acesso de {client.trade_name || client.legal_name}</h2><p>O usuário verá somente obras vinculadas a este cliente e conteúdos liberados pela equipe.</p>{error && <div className="inline-error">{error}</div>}{message && <div className="portal-user-message">{message}</div>}<form className="portal-user-create" onSubmit={create}><Field label="Nome do contato" name="name" required /><Field label="E-mail de acesso" name="email" type="email" required /><Field label="Senha temporária" name="password" type="password" minLength="12" required /><small>Crie uma senha com pelo menos 12 caracteres e compartilhe com o contato por um canal seguro.</small><button className="blue-button" disabled={busy}>{busy ? 'Criando…' : 'Criar acesso'}</button></form><div className="portal-user-list">{users.map((user) => <div key={user.id}><span><b>{user.name}</b><small>{user.email} · {user.status}</small></span><span className="portal-user-actions"><button className="table-action" onClick={() => resetPassword(user)}>Redefinir senha</button><button className="table-action" onClick={() => toggle(user)}>{user.status === 'ATIVO' ? 'Desativar' : 'Ativar'}</button></span></div>)}{!users.length && <p>Nenhum acesso criado.</p>}</div><div className="modal-actions"><button className="outline-button" onClick={onClose}>Fechar</button></div></div></div>
}
function SuppliersPage({ suppliers, pagination, onLoad, onSave, onArchive, notify, can }) { const [search, setSearch] = useState(''); const [city, setCity] = useState(''); const [category, setCategory] = useState(''); const [modal, setModal] = useState(null); const [viewing, setViewing] = useState(null); function filter(event) { event.preventDefault(); onLoad({ search, city, category, page: 1 }) } return <><SectionHeading kicker="SUPRIMENTOS" title="Fornecedores" description="Cadastre parceiros e acompanhe compras, cotações e pagamentos." action={can('suppliers', 'create') && <button className="blue-button" onClick={() => setModal({})}><Plus size={17} /> Novo fornecedor</button>} /><form className="filter-bar panel" onSubmit={filter}><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar fornecedor, CNPJ ou e-mail" /></label><input className="filter-input" value={city} onChange={(event) => setCity(event.target.value)} placeholder="Cidade" /><input className="filter-input" value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Categoria" /><button className="outline-button">Filtrar</button></form><div className="page-panel panel"><PanelHeading title={`${pagination.total || suppliers.length} fornecedores`} subtitle="Dados persistidos por empresa" action={<button className="quiet-button" onClick={() => onLoad({ sort: 'legal_name', direction: 'asc' })}>Ordenar A-Z <ArrowRight size={14} /></button>} /><div className="table-scroll"><table><thead><tr><th>FORNECEDOR</th><th>CNPJ</th><th>CONTATO</th><th>CIDADE</th><th>CATEGORIA</th><th /></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td><div className="project-name"><span className="project-icon blue"><UsersRound size={15} /></span><span><b>{supplier.trade_name || supplier.legal_name}</b><small>{supplier.legal_name}</small></span></div></td><td>{supplier.document || 'Não informado'}</td><td><b>{supplier.contact_name || 'Sem contato'}</b><small>{supplier.email || supplier.phone || 'Sem canal'}</small></td><td>{supplier.city || '-'}{supplier.state ? ` / ${supplier.state}` : ''}</td><td><em className="status blue">{supplier.category || 'Geral'}</em></td><td><div className="row-actions"><button className="table-action" onClick={() => setViewing(supplier)}>Ver</button>{can('suppliers', 'edit') && <button className="table-action" onClick={() => setModal(supplier)}>Editar</button>}{can('suppliers', 'archive') && <button className="table-action danger" onClick={() => onArchive(supplier)}>Arquivar</button>}</div></td></tr>)}</tbody></table>{!suppliers.length && <div className="empty">Nenhum fornecedor encontrado. Cadastre o primeiro parceiro.</div>}</div><Pagination pagination={pagination} onPage={(page) => onLoad({ page })} /></div>{modal && <SupplierModal supplier={modal.id ? modal : null} onClose={() => setModal(null)} onSave={(data) => { onSave(data, modal.id); setModal(null) }} />}{viewing && <SupplierDetails supplier={viewing} onClose={() => setViewing(null)} notify={notify} />}</> }
function Pagination({ pagination, onPage }) { if (!pagination?.totalPages || pagination.totalPages <= 1) return null; return <div className="pagination"><span>Página {pagination.page} de {pagination.totalPages} · {pagination.total} registros</span><div><button className="outline-button" disabled={pagination.page <= 1} onClick={() => onPage(pagination.page - 1)}>Anterior</button><button className="outline-button" disabled={pagination.page >= pagination.totalPages} onClick={() => onPage(pagination.page + 1)}>Próxima</button></div></div> }
function SupplierModal({ supplier, onClose, onSave }) { const field = (name) => supplier?.[name] || ''; return <div className="modal-layer" onClick={onClose}><form className="modal-card supplier-modal" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const data = Object.fromEntries(form.entries()); onSave(data) }} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">{supplier ? 'EDITAR FORNECEDOR' : 'NOVO FORNECEDOR'}</span><h2>{supplier ? 'Atualize os dados do parceiro' : 'Cadastre um fornecedor'}</h2><p>Os dados ficam isolados na empresa atual e entram no histórico de compras.</p><div className="form-grid"><Field label="Razão social" name="legal_name" defaultValue={field('legal_name')} placeholder="Razão social" /><Field label="Nome fantasia" name="trade_name" defaultValue={field('trade_name')} placeholder="Nome fantasia" /></div><div className="form-grid"><Field label="CPF/CNPJ" name="document" defaultValue={field('document')} placeholder="00.000.000/0000-00" /><Field label="Inscrição estadual" name="state_registration" defaultValue={field('state_registration')} placeholder="Inscrição estadual" /></div><div className="form-grid"><Field label="E-mail" name="email" type="email" defaultValue={field('email')} placeholder="contato@empresa.com" /><Field label="Telefone" name="phone" defaultValue={field('phone')} placeholder="(00) 00000-0000" /></div><div className="form-grid"><Field label="CEP" name="zip_code" defaultValue={field('zip_code')} placeholder="00000-000" /><Field label="Cidade" name="city" defaultValue={field('city')} placeholder="Rio Verde" /></div><div className="form-grid"><Field label="Endereço" name="address" defaultValue={field('address')} placeholder="Rua / Avenida" /><Field label="Número" name="address_number" defaultValue={field('address_number')} placeholder="100" /></div><div className="form-grid"><Field label="Pessoa de contato" name="contact_name" defaultValue={field('contact_name')} placeholder="Nome do contato" /><Field label="Categoria" name="category" defaultValue={field('category')} placeholder="Material estrutural" /></div><div className="form-grid"><Field label="Condição de pagamento" name="payment_terms" defaultValue={field('payment_terms')} placeholder="28 dias" /><Field label="Chave PIX" name="pix_key" defaultValue={field('pix_key')} placeholder="CNPJ ou e-mail" /></div><div className="form-grid"><Field label="Banco" name="bank" defaultValue={field('bank')} placeholder="Banco" /><Field label="Agência" name="bank_branch" defaultValue={field('bank_branch')} placeholder="Agência" /></div><Field label="Conta" name="bank_account" defaultValue={field('bank_account')} placeholder="Conta corrente" /><label className="field"><span>Estado</span><select name="state" defaultValue={field('state') || 'GO'}>{BRAZIL_STATES.map((state) => <option key={state}>{state}</option>)}</select></label><label className="field"><span>Observações</span><textarea name="notes" defaultValue={field('notes')} placeholder="Informações adicionais" /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Salvar fornecedor</button></div></form></div> }
function HistoryPanel({ recordId, module }) { const [state, setState] = useState({ loading: false, error: '', entries: [] }); async function load() { setState({ loading: true, error: '', entries: [] }); const session = JSON.parse(localStorage.getItem('nexora-session') || 'null'); try { const response = await fetch(`${API_URL}/audit-logs/by-entity/${recordId}?module=${encodeURIComponent(module)}`, { headers: { Authorization: `Bearer ${session?.token || ''}` } }); if (response.status === 403) return setState({ loading: false, error: 'Histórico não disponível para este perfil.', entries: [] }); if (!response.ok) throw new Error('histórico'); setState({ loading: false, error: '', entries: await response.json() }) } catch { setState({ loading: false, error: 'Não foi possível carregar o histórico.', entries: [] }) } } // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  // oxlint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { load() }, [recordId, module]); if (state.loading) return <DataState message="CARREGANDO HISTÓRICO..." />; if (state.error) return <div className="empty">{state.error}</div>; if (!state.entries.length) return <div className="empty">Não há ações registradas.</div>; return <div className="history-list">{state.entries.map((entry) => <article className="history-entry" key={entry.id}><time>{new Date(entry.created_at).toLocaleString('pt-BR')}</time><strong>Autor: {entry.user_name || 'Usuário não identificado'}</strong><span>{entry.action} · {entry.module}</span>{(entry.new_value || entry.old_value) && <small>{entry.new_value || entry.old_value}</small>}</article>)}</div> }
function SupplierDetails({ supplier, onClose, notify }) { const [history, setHistory] = useState(false); return <div className="modal-layer" onClick={onClose}><div className="modal-card supplier-details" onClick={(event) => event.stopPropagation()}><button className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">FICHA DO FORNECEDOR</span><h2>{supplier.trade_name || supplier.legal_name}</h2><p>{supplier.legal_name} · {supplier.document || 'Documento não informado'}</p><div className="detail-tabs"><button className={!history ? 'selected' : ''} onClick={() => setHistory(false)}>Resumo</button><button onClick={() => notify('Histórico de compras pronto para conectar.')}>Compras</button><button onClick={() => notify('Cotações do fornecedor.')}>Cotações</button><button onClick={() => notify('Pagamentos do fornecedor.')}>Pagamentos</button><button onClick={() => notify('Contratos do fornecedor.')}>Contratos</button><button onClick={() => notify('Documentos do fornecedor.')}>Documentos</button><button className={history ? 'selected' : ''} onClick={() => setHistory(true)}>Histórico</button></div>{history ? <HistoryPanel recordId={supplier.id} module="SUPPLIERS" /> : <div className="supplier-summary"><div><small>Contato</small><b>{supplier.contact_name || 'Não informado'}</b></div><div><small>E-mail</small><b>{supplier.email || 'Não informado'}</b></div><div><small>Telefone</small><b>{supplier.phone || 'Não informado'}</b></div><div><small>Localização</small><b>{supplier.city || '-'} / {supplier.state || '-'}</b></div></div>}</div></div> }
function PurchasesPage({ requests, quotations, session, projects = [], onCreateRequest, onSelectQuotation, onStockUpdated, notify }) { const [checklistRequest, setChecklistRequest] = useState(null); const [checklistPickerOpen, setChecklistPickerOpen] = useState(false); const [compare, setCompare] = useState(null); const [createOpen, setCreateOpen] = useState(false); const [search, setSearch] = useState(''); const [status, setStatus] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const filtered = requests.filter((request) => `${request.number || ''} ${request.justification || ''} ${request.status || ''}`.toLowerCase().includes(search.toLowerCase()) && (!status || request.status === status) && (!from || (request.requested_date || request.created_at || '') >= from) && (!to || (request.requested_date || request.created_at || '') <= to)); return <><SectionHeading kicker="SUPRIMENTOS" title="Compras" description="Cadastre solicitações, acompanhe aprovações e confira materiais recebidos." action={<div className="row-actions"><button className="outline-button" onClick={() => setChecklistPickerOpen(true)}><ClipboardList size={17} /> Criar checklist</button><button className="blue-button" onClick={() => setCreateOpen(true)}><Plus size={17} /> Nova solicitação</button></div>} /><div className="purchase-flow"><span className="active">Solicitações das obras</span><ArrowRight size={15} /><span>Cotação</span><ArrowRight size={15} /><span className="active">Comparação</span><ArrowRight size={15} /><span>Aprovação</span><ArrowRight size={15} /><span>Ordem de compra</span><ArrowRight size={15} /><span>Checklist e conferência</span></div><div className="filter-bar panel"><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar solicitação" /></label><label className="field"><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Todos os status</option>{['ABERTA', 'EM_COTACAO', 'APROVADA', 'RECEBIDA', 'CANCELADA'].map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Solicitada de</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label><label className="field"><span>Até</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label></div><div className="page-panel panel"><PanelHeading title={`${filtered.length} solicitações`} subtitle="Pedidos semanais recebidos de todas as obras" action={<div className="row-actions"><button className="quiet-button" onClick={() => notify('Exportação disponível por endpoint protegido.')}>Exportar <ArrowRight size={14} /></button></div>} /><div className="table-scroll"><table><thead><tr><th>OBRA</th><th>NÚMERO</th><th>JUSTIFICATIVA</th><th>PRIORIDADE</th><th>NECESSÁRIA EM</th><th>STATUS</th><th /></tr></thead><tbody>{filtered.map((request) => { const requestQuotes = quotations.filter((quotation) => quotation.purchase_request_id === request.id); return <tr key={request.id}><td>{projects.find((project) => project.id === request.project_id)?.name || "Obra não informada"}</td><td><b>{request.number || request.id.slice(0, 8)}</b></td><td>{request.justification}</td><td>{request.priority || 'Normal'}</td><td>{request.needed_date || '-'}</td><td><em className={`status ${request.status === 'APROVADA' ? 'green' : 'blue'}`}>{request.status}</em></td><td>{requestQuotes.length > 0 && <button className="table-action" onClick={() => setCompare(request)}>Comparar {requestQuotes.length}</button>}<button className="table-action" onClick={() => setChecklistRequest(request)}>Checklist de envio</button></td></tr> })}</tbody></table>{!filtered.length && <div className="empty">Nenhuma solicitação encontrada.</div>}</div></div>{createOpen && <PurchaseRequestModal projects={projects} onClose={() => setCreateOpen(false)} onCreate={(data) => { onCreateRequest(data); setCreateOpen(false) }} />} {checklistPickerOpen && <ChecklistRequestPicker requests={requests} projects={projects} onClose={() => setChecklistPickerOpen(false)} onChoose={(request) => { setChecklistPickerOpen(false); setChecklistRequest(request) }} />} {checklistRequest && <PurchaseChecklistModal request={checklistRequest} session={session} onStockUpdated={onStockUpdated} notify={notify} onClose={() => setChecklistRequest(null)} />}{compare && <QuoteCompareModal request={compare} quotations={quotations.filter((quotation) => quotation.purchase_request_id === compare.id)} onClose={() => setCompare(null)} onSelect={(quotation) => { onSelectQuotation(quotation); setCompare(null) }} />}</> }
function ChecklistRequestPicker({ requests, projects, onClose, onChoose }) { const availableRequests = requests; return <div className="modal-layer" onClick={onClose}><div className="modal-card" onClick={(event) => event.stopPropagation()}><button className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">SETOR DE COMPRAS</span><h2>Criar checklist de envio</h2><p>Selecione a solicitação da obra e informe os itens e quantidades que serão enviados.</p>{availableRequests.length ? <div className="checklist-request-list">{availableRequests.map((request) => <button className="checklist-request-option" key={request.id} onClick={() => onChoose(request)}><span><b>{projects.find((project) => project.id === request.project_id)?.name || 'Obra não informada'}</b><small>{request.number || request.id.slice(0, 8)} · {request.justification}</small></span><ArrowRight size={16} /></button>)}</div> : <div className="empty">Nenhuma solicitação foi encontrada. As solicitações enviadas pelas obras aparecerão aqui.</div>}<div className="modal-actions"><button className="outline-button" onClick={onClose}>Fechar</button></div></div></div> }function PurchaseChecklistModal({ request, session, onStockUpdated, notify, onClose }) { const [items, setItems] = useState([]); const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const headers = { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' }; useEffect(() => { let active = true; (async () => { try { const response = await fetch(API_URL + '/purchase-requests/' + request.id + '/checklist', { headers }); const saved = await response.json(); if (!response.ok) throw new Error(saved.error); if (saved.items && saved.items.length) { if (active) setItems(saved.items) } else { const itemResponse = await fetch(API_URL + '/purchase-requests/' + request.id + '/items', { headers }); const source = await itemResponse.json(); if (active) setItems(source.map((item) => ({ description: item.description, quantity: Number(item.quantity), received_quantity: 0 }))) } } catch (error) { notify(error.message || 'Não foi possível carregar o checklist.') } finally { if (active) setLoading(false) } })(); return () => { active = false } }, [request.id]); async function save() { setSaving(true); try { const response = await fetch(API_URL + '/purchase-requests/' + request.id + '/checklist', { method: 'PUT', headers, body: JSON.stringify({ items }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setItems(result.items); onStockUpdated?.(); notify('Checklist salvo e estoque da obra atualizado.') } catch (error) { notify(error.message || 'Não foi possível salvar o checklist.') } finally { setSaving(false) } } return <div className="modal-layer" onClick={onClose}><div className="modal-card" onClick={(event) => event.stopPropagation()}><button className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">CONFERÊNCIA DE MATERIAIS</span><h2>Checklist da obra</h2><p>Ajuste o que foi liberado pelo setor de compras. O almoxarife informa a quantidade conferida quando o material chegar.</p>{loading ? <div className="empty">Carregando itens…</div> : <div className="supply-lines">{items.map((item, index) => <div className="checklist-line" key={index}><b>{item.description}</b><label className="field"><span>Quantidade enviada</span><input type="number" min="0.01" step="any" value={item.quantity} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, quantity: Number(event.target.value) } : row))} /></label><label className="field"><span>Conferida na obra</span><input type="number" min="0" max={item.quantity} step="any" value={item.received_quantity || 0} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, received_quantity: Number(event.target.value) } : row))} /></label></div>)}{!items.length && <div className="empty">Esta solicitação não possui itens para conferir.</div>}</div>}<div className="modal-actions"><button className="outline-button" onClick={onClose}>Fechar</button><button className="blue-button" disabled={loading || saving || !items.length} onClick={save}>{saving ? 'Salvando…' : 'Salvar checklist'}</button></div></div></div> }function QuoteCompareModal({ request, quotations, onClose, onSelect }) { return <div className="modal-layer" onClick={onClose}><div className="modal-card quote-modal" onClick={(event) => event.stopPropagation()}><button className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">COMPARAÇÃO DE COTAÇÕES</span><h2>{request.number || request.id.slice(0, 8)}</h2><p>{request.justification}</p><div className="quote-compare">{quotations.map((quotation) => <article className="quote-card" key={quotation.id}><strong>{quotation.supplier_name || quotation.supplier_id}</strong><span>Valor total <b>R$ {Number(quotation.total || 0).toLocaleString('pt-BR')}</b></span><span>Valor unitário <b>R$ {Number(quotation.unit_price || 0).toLocaleString('pt-BR')}</b></span><span>Frete <b>R$ {Number(quotation.freight || 0).toLocaleString('pt-BR')}</b></span><span>Entrega <b>{quotation.delivery_days || '-'} dias</b></span><span>Pagamento <b>{quotation.payment_terms || '-'}</b></span><span>Validade <b>{quotation.valid_until || '-'}</b></span><button className="blue-button" onClick={() => onSelect(quotation)} disabled={quotation.status === 'SELECIONADA'}>{quotation.status === 'SELECIONADA' ? 'Selecionada' : 'Selecionar fornecedor'}</button></article>)}</div></div></div> }
function PurchaseRequestModal({ projects = [], onClose, onCreate }) { const [items, setItems] = useState([{ description: '', quantity: '1', unit: 'UN' }]); return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = Object.fromEntries(new FormData(event.currentTarget)); onCreate({ ...form, items: items.filter((item) => item.description.trim()) }) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">SOLICITAÇÃO DE COMPRA</span><h2>Nova solicitação</h2><p>Informe a obra, o setor e os materiais necessários.</p><div className="form-grid"><label className="field"><span>Obra</span><select name="project_id" required defaultValue=""><option value="" disabled>Selecione a obra</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label className="field"><span>Prioridade</span><select name="priority" defaultValue="NORMAL"><option>NORMAL</option><option>URGENTE</option><option>BAIXA</option></select></label></div><div className="form-grid"><Field label="Data da solicitação" name="requested_date" type="date" /><Field label="Data necessária" name="needed_date" type="date" /></div><div className="form-grid"><Field label="Departamento" name="department" placeholder="Ex.: Manutenção" /><Field label="Categoria" name="category" placeholder="Ex.: Material elétrico" /></div><div className="form-grid"><Field label="Centro de custo" name="cost_center" placeholder="Obras / Campo" /><label className="field"><span>Execução</span><select name="performed_by_project" defaultValue="0"><option value="0">Setor de compras</option><option value="1">Própria obra</option></select></label></div><Field label="Justificativa" name="justification" placeholder="Explique a necessidade da compra" required /><div className="supply-lines"><div className="supply-lines-heading"><strong>Materiais solicitados</strong><button type="button" className="quiet-button" onClick={() => setItems((current) => [...current, { description: '', quantity: '1', unit: 'UN' }])}><Plus size={14} /> Adicionar item</button></div>{items.map((item, index) => <div className="supply-line" key={index}><Field label="Material" value={item.description} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} required /><Field label="Quantidade" type="number" min="0.01" step="any" value={item.quantity} onChange={(event) => setItems((current) => current.map((row, i) => i === index ? { ...row, quantity: event.target.value } : row))} required /></div>)}</div><label className="field"><span>Observações</span><textarea name="observations" placeholder="Informações complementares" /></label><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Enviar solicitação</button></div></form></div> }function StockMovementModal({ supplies, projects, onClose, onSubmit }) { const [action, setAction] = useState('RETIRADA'); return <div className="modal-layer" onClick={onClose}><form className="modal-card" onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); const form = Object.fromEntries(new FormData(event.currentTarget)); onSubmit({ ...form, action }) }}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">MOVIMENTAÇÃO DE ESTOQUE</span><h2>Novo registro</h2><p>Registre a retirada de um item emprestado ou sua devolução ao almoxarifado.</p><label className="field"><span>Tipo de registro</span><select value={action} onChange={(event) => setAction(event.target.value)}><option value="RETIRADA">Empréstimo / retirada</option><option value="DEVOLUCAO">Devolução</option></select></label><label className="field"><span>Material</span><select name="product_id" required defaultValue=""><option value="" disabled>Selecione o material do estoque</option>{supplies.map((item) => <option key={item.id} value={item.id}>{item.name} · saldo {item.quantity}</option>)}</select></label><div className="form-grid"><label className="field"><span>Obra de destino (opcional)</span><select name="project_id" defaultValue=""><option value="">Estoque central</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><Field label="Quantidade" name="quantity" type="number" min="0.01" step="any" required /></div><Field label="Funcionário responsável" name="employee_name" placeholder="Nome do auxiliar ou funcionário" required /><Field label="Observação (opcional)" name="note" placeholder="Ex.: ferramenta emprestada para montagem" /><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">{action === 'RETIRADA' ? 'Registrar empréstimo' : 'Registrar devolução'}</button></div></form></div> }function SupplyModal({ projects, onClose, onCreate }) { const [items, setItems] = useState([{ name: '', category: 'Ferramenta', amount: '1', tone: 'green', status: 'Em dia' }]); function updateItem(index, field, value) { setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item)) } function addItem() { setItems((current) => [...current, { name: '', category: 'Ferramenta', amount: '1', tone: 'green', status: 'Em dia' }]) } return <div className="modal-layer" onClick={onClose}><form className="modal-card supply-modal" onSubmit={(event) => { event.preventDefault(); const form = new FormData(event.currentTarget); onCreate({ items: items.filter((item) => item.name), obra: form.get('obra'), purchaseDate: form.get('purchaseDate'), invoice: form.get('invoice')?.name }) }} onClick={(event) => event.stopPropagation()}><button type="button" className="modal-x" onClick={onClose}><X size={18} /></button><span className="section-kicker">ENTRADA DE COMPRA</span><h2>Novo insumo</h2><p>Registre vários itens da mesma compra com uma única nota fiscal.</p><div className="form-grid"><label className="field"><span>Obra de destino</span><select name="obra" required defaultValue=""><option value="" disabled>Selecione a obra</option>{projects.map((project) => <option key={project.code}>{project.name}</option>)}</select></label><Field label="Data da compra" name="purchaseDate" type="date" required /></div><label className="file-field"><span>Nota fiscal em PDF</span><input type="file" name="invoice" accept="application/pdf" required /><small>Uma nota pode conter todos os insumos desta compra.</small></label><div className="supply-lines"><div className="supply-lines-heading"><strong>Itens da compra</strong><button type="button" className="quiet-button" onClick={addItem}><Plus size={14} /> Adicionar item</button></div>{items.map((item, index) => <div className="supply-line" key={index}><label className="field"><span>Tipo do insumo</span><select required value={item.name} onChange={(event) => updateItem(index, 'name', event.target.value)}><option value="">Selecione</option>{['Lixadeira', 'Parafusadeira', 'Máquina de solda', 'Eletrodo', 'Chave de fenda', 'Fita isolante', 'Fita zebrada', 'Chapas galvanizadas', 'Parafusos', 'Sensor de temperatura', 'Outro'].map((name) => <option key={name}>{name}</option>)}</select></label><label className="field"><span>Categoria</span><select value={item.category} onChange={(event) => updateItem(index, 'category', event.target.value)}><option>Ferramenta</option><option>Material elétrico</option><option>Material estrutural</option><option>Consumível</option></select></label><Field label="Quantidade" name={`amount-${index}`} type="number" min="1" value={item.amount} onChange={(event) => updateItem(index, 'amount', event.target.value)} /></div>)}</div><div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Cancelar</button><button className="blue-button">Adicionar ao estoque</button></div></form></div> }

function BusinessModulePage({ module, liveStats, session }) {
  const [budgets, setBudgets] = useState([])
  const [budgetLoading, setBudgetLoading] = useState(false)
  const [budgetError, setBudgetError] = useState('')
  const isBudgets = module === 'Orçamentos e propostas'
  const isReports = module === 'Relatórios'
  useEffect(() => {
    if (!isBudgets || !session?.token) return undefined
    let active = true
    setBudgetLoading(true); setBudgetError('')
    fetch(`${API_URL}/budgets?page=1&pageSize=100`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Não foi possível carregar os orçamentos.'); return rowsFrom(payload) })
      .then((rows) => { if (active) setBudgets(rows) })
      .catch((error) => { if (active) setBudgetError(error.message || 'Não foi possível carregar os orçamentos.') })
      .finally(() => { if (active) setBudgetLoading(false) })
    return () => { active = false }
  }, [isBudgets, session?.token])
  const descriptions = {
    'Leads e CRM': 'Acompanhe oportunidades comerciais e o relacionamento com seus clientes.',
    'Orçamentos e propostas': 'Consulte os orçamentos comerciais registrados para seus clientes e obras.',
    'Relatórios': 'Indicadores atuais da operação para acompanhar a gestão da empresa.',
  }
  return <>
    <SectionHeading kicker={isReports ? 'GESTÃO E ANÁLISE' : 'GESTÃO COMERCIAL'} title={module} description={descriptions[module] || 'Área de trabalho da empresa.'} />
    {isBudgets ? <section className="page-panel panel"><PanelHeading title={`${budgets.length} orçamentos`} subtitle="Registros cadastrados na empresa" />{budgetLoading ? <DataState message="Carregando orçamentos…" /> : budgetError ? <DataState message={budgetError} /> : budgets.length ? <div className="table-scroll"><table><thead><tr><th>NÚMERO</th><th>TOTAL</th><th>STATUS</th><th>CRIADO EM</th></tr></thead><tbody>{budgets.map((budget) => <tr key={budget.id}><td><b>{budget.number}</b></td><td>R$ {Number(budget.total || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td><td><em className={`status ${budget.status === 'APROVADO' ? 'green' : 'blue'}`}>{budget.status || 'RASCUNHO'}</em></td><td>{budget.created_at ? new Date(budget.created_at).toLocaleDateString('pt-BR') : '—'}</td></tr>)}</tbody></table></div> : <DataState message="Ainda não há orçamentos cadastrados." />}</section>
      : isReports ? <><div className="metric-grid">{(liveStats?.stats || []).map((stat) => <Metric key={stat.label} icon={iconComponents[stat.icon] || BarChart3} label={stat.label} value={stat.value} detail={stat.detail} color={stat.tone || 'blue'} />)}</div><section className="page-panel panel"><PanelHeading title="Relatórios de gestão" subtitle="Resumo baseado nos dados disponíveis para sua empresa" />{liveStats?.stats?.length ? <div className="module-list">{liveStats.stats.map((stat) => <div className="module-row" key={stat.label}><div><b>{stat.label}</b><small>{stat.detail}</small></div><strong>{stat.value}</strong></div>)}</div> : <DataState message="Não há indicadores disponíveis para exibir." />}</section></>
        : <section className="page-panel panel"><PanelHeading title="Leads e oportunidades" subtitle="Relacionamento comercial" /><DataState message="A tela de Leads e CRM está disponível. Ainda não há registros comerciais cadastrados." /></section>}
  </>
}

function HelpPage() {
  const topics = [
    ['Projetos e obras', 'Cadastre as obras para relacionar equipes, solicitações de materiais e atividades de campo.'],
    ['Funcionários e segurança', 'Mantenha os cadastros da equipe, documentos, certificados e validades atualizados.'],
    ['Estoque e compras', 'Registre empréstimos e devoluções no Estoque. As solicitações das obras e checklists ficam em Compras.'],
    ['Documentos e contratos', 'Use as pastas para organizar arquivos da empresa e contratos em PDF.'],
  ]
  return <><SectionHeading kicker="SUPORTE" title="Central de ajuda" description="Orientações rápidas para as principais áreas do Nexora." /><div className="help-grid">{topics.map(([title, text]) => <article className="help-card" key={title}><CircleHelp size={21} /><h3>{title}</h3><p>{text}</p></article>)}</div></>
}

const SettingsPage = AdminPage
function AdministrationPage({ session, notify }) { return <AdminPage session={session} notify={notify} /> }

export { AdminPage, AdministrationPage, AppNew, AuthScreen, ClientsPage, HistoryPanel, Pagination, ProjectsPage, StockPage, SuppliersPage }
export default AppNew
