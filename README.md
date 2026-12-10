# Nexora

Sistema de gestao empresarial para instalacao e acompanhamento de silos e secadores de graos.

## Estrutura

- `frontend`: dashboard React + Vite.
- `backend`: API Express + PostgreSQL com autenticação JWT, multi-tenant, auditoria e dados persistentes.
- `images`: assets originais da marca.

## Executar

Terminal 1:

```powershell
npm --prefix F:\Nexora\backend start
```

Terminal 2:

```powershell
npm --prefix F:\Nexora\frontend run dev
```

API: `http://localhost:3333`
Frontend: endereço exibido pelo Vite, normalmente `http://localhost:5173`

## Banco de dados (PostgreSQL)

O backend usa **PostgreSQL** sempre que a variável `DATABASE_URL` está definida. Sem ela, cai para o SQLite (apenas para desenvolvimento local e testes).

```text
DATABASE_URL=postgresql://usuario:senha@host:5433/nexora
```

Num banco vazio o schema é criado automaticamente na primeira execução (tabelas, índices e permissões padrão).

### Migrar um SQLite existente

```powershell
npm --prefix F:\Nexora\backend run migrate -- F:\Nexora\backend\nexora.sqlite
```

O script `backend/migrate-sqlite-to-postgres.js` copia as tabelas respeitando as chaves estrangeiras, é idempotente (pode ser executado de novo) e imprime, tabela a tabela, quantas linhas foram migradas e quaisquer colunas ausentes no destino. Requer `DATABASE_URL` e as dependências de desenvolvimento instaladas (`npm install` na pasta `backend`, porque usa o pacote `sqlite3`).

## Deploy

- Frontend: GitHub Pages (deployment automático via GitHub Actions).
- Backend: Render como serviço Node.js usando `npm start`.
- Banco: PostgreSQL configurado pela variável `DATABASE_URL` (Render Postgres, Supabase ou outro provedor). O schema é criado automaticamente na primeira execução.
- Uploads: `backend/storage/<company_id>` no mesmo Persistent Disk.

### Frontend (GitHub Pages)

Configurar um Secret no repositório GitHub: `VITE_API_URL`

```
https://<seu-backend>.onrender.com/api
```

O repositório deve ter GitHub Pages habilitado nas settings (fonte: GitHub Actions).

### Backend (Render)

Variáveis de ambiente obrigatórias:

```text
NODE_ENV=production
PORT=10000
NEXORA_JWT_SECRET=<segredo forte configurado no painel do Render>
FRONTEND_ORIGIN=https://<username>.github.io
AI_PROVIDER=puter
AI_API_KEY=
```

O CORS em produção só libera a origem exata definida em `FRONTEND_ORIGIN` (mais `http://localhost:5173`/`3000` para desenvolvimento). Configure `FRONTEND_ORIGIN` com a origem completa do GitHub Pages, por exemplo `https://didiodi1020.github.io` (sem o caminho `/Nexora`).

O valor de `NEXORA_JWT_SECRET` deve ser criado somente no painel do Render. Não publique segredos no repositório.

Quando o banco estiver no Supabase, configure `DATABASE_URL` no painel do Render usando a conexão **Session Pooler** do Supabase (porta `5432`). O endereço direto do banco Supabase pode resolver para IPv6, que não tem saída suportada pelo Render, causando `ENETUNREACH`. No Session Pooler, use o host e o usuário fornecidos em Supabase → Connect → Session Pooler; mantenha a senha somente como variável secreta no Render. O `render.yaml` deixa essa variável fora do Blueprint para preservar o valor configurado no painel.

A API possui autenticação em `/api/auth`, dashboard e projetos protegidos por JWT, clientes, busca global e auditoria. A Fase 3 adiciona CRUDs protegidos para produtos, categorias, locais, fornecedores, compras, contas a pagar/receber, transações, centros de custo, funcionários, equipamentos, contratos, orçamentos, documentos, agenda, notificações e manutenção.

## Fase 4

Conectado à interface existente:

- Fornecedores: CRUD real, formulário completo, filtros por cidade/categoria, ordenação, paginação, visualização e arquivamento.
- Compras: solicitações reais, itens, cotações, aprovação e criação de ordem; recebimento atualiza estoque em transação.
- Financeiro: contas a pagar/receber, criação, listagem, pagamento/recebimento e transação financeira automática.
- Equipamentos: cadastro real e listagem.
- Agenda: eventos persistidos e criação pela tela atual.
- Documentos: upload local protegido por empresa, metadados, busca/filtro e download autenticado.

Upload local: `backend/storage/<company_id>`. O endpoint nunca expõe o caminho físico e verifica o tenant pela sessão.

Operações de estoque:

- `GET /api/inventory`
- `GET /api/inventory/movements`
- `POST /api/inventory/movements`
- `GET/POST /api/inventory/reservations`
- `POST /api/purchase-orders/:id/receive`

Todos os registros filtram por `company_id`, exigem JWT e as alterações importantes geram `audit_logs`. Com `DATABASE_URL` definida o banco é o PostgreSQL; sem ela o backend usa `backend/nexora.sqlite` apenas em desenvolvimento local. O seed de demonstração é separado:

```powershell
npm --prefix F:\Nexora\backend run seed
```

Usuário do seed: `demo@nexora.local` / `nexora123`.

Testes:

```powershell
npm --prefix F:\Nexora\backend test
npm --prefix F:\Nexora\frontend run build
npm --prefix F:\Nexora\frontend run lint
```

Suíte atual: 32 testes, incluindo autenticação, isolamento multi-tenant, fornecedores, compras, recebimento com estoque, pagamento com transação, upload/download, equipamentos, agenda, filtros e paginação. O mesmo resultado (30 aprovados) é obtido com `DATABASE_URL` apontando para PostgreSQL ou sem ela (SQLite).

## Nexora AI — situação atual

- Respostas fixas demonstrativas removidas da interface.
- Não existe integração externa ou endpoint de conversa nesta etapa.
- Contexto disponível para uma futura implementação: `/api/dashboard`, `/api/projects`, `/api/inventory`, `/api/accounts-payable`, `/api/accounts-receivable` e `/api/global-search`.
- A interface informa explicitamente que a IA está pendente, sem apresentar números simulados.

Pendências desta etapa: exportação CSV/Excel/PDF, armazenamento cloud S3, telas de cotação/comparação e manutenção com todos os campos avançados, edição/exclusão visual de equipamentos e eventos, e testes automatizados de componentes frontend.
