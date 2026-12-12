# @pingdock/web

Frontend SPA do [PingDock](../../README.md), construído com **React 19**, **Vite 8**, **TypeScript 6**, **Tailwind CSS v4** e componentes baseados em **Base UI** (`@base-ui/react`) no padrão **shadcn/ui**. Responsável pela montagem das requisições HTTP, exibição formatada das respostas e persistência do histórico no navegador.

## Arquitetura e fluxo de dados

O componente [`App.tsx`](./src/App.tsx) atua como orquestrador central do estado do compositor (`method`, `url`, `headers`, `body`, `selectedHistoryId`), conectando os painéis de entrada, a comunicação com o proxy via `useClientRequest` e o histórico persistente via `useHistory`.

```mermaid
flowchart TD
    App["App.tsx (Estado do compositor)"]

    App --> ReqBar["RequestBar (método + URL + envio)"]
    App --> ReqTabs["RequestTabs (Headers + Body JSON)"]
    ReqTabs --> HeaderInput["HeaderItemInput"]

    ReqBar -->|"handleSubmit()"| HookReq["useClientRequest()"]
    HookReq -->|"buildHeadersRecord()"| LibReq["lib/request.ts"]
    HookReq -->|"POST /api/proxy"| Proxy["Dev: Vite proxy :3001 | Prod: mesma origem"]
    Proxy -->|"ProxyResponse / ProxyRequestError"| RespPanel["ResponsePanel"]
    RespPanel --> RespBody["ResponseContent (JSON / texto / 204)"]
    RespPanel --> RespHeaders["ResponseHeaders"]

    HookReq -->|"Sucesso -> addEntry()"| HookHist["useHistory() (FIFO max 50)"]
    HookHist --> HookLS["useLocalStorage('pingdock_history')"]
    HookHist --> Sidebar["AppSidebar + HistorySidebar"]
    Sidebar -->|"onSelect(item) -> restaura compositor"| App
```

## Estrutura de diretórios

```text
apps/web/
├── public/                       # Arquivos estáticos copiados na raiz do build
├── test/
│   └── setup.ts                  # Setup Vitest (@testing-library/jest-dom + cleanup)
├── src/
│   ├── App.tsx                   # Orquestrador da interface (sidebar, compositor e resposta)
│   ├── main.tsx                  # Ponto de entrada React (SidebarProvider + App)
│   ├── index.css                 # Tailwind CSS v4 e tokens visuais
│   ├── components/
│   │   ├── history-sidebar.tsx   # Lista, seleção, remoção e limpeza do histórico
│   │   ├── layout/
│   │   │   └── app-sidebar.tsx   # Container responsivo (offcanvas) da sidebar
│   │   ├── request/
│   │   │   ├── request-bar.tsx       # Seletor de método, input de URL e botão Enviar
│   │   │   ├── request-tabs.tsx      # Abas Headers e Body (JSON desabilitado em GET)
│   │   │   └── header-item-input.tsx # Linha chave/valor com checkbox de ativação
│   │   ├── response/
│   │   │   ├── response-panel.tsx    # Metadados (status/latência), estados vazio/loading/erro
│   │   │   ├── response-content.tsx  # Renderização formatada de JSON, texto ou 204
│   │   │   └── response-headers.tsx  # Listagem dos headers retornados pela API
│   │   └── ui/                   # Primitivos reutilizáveis (@base-ui/react + CVA)
│   ├── hooks/
│   │   ├── use-client-request.ts # Envio para POST /api/proxy e tratamento de erros
│   │   ├── use-history.ts        # Regras FIFO (50 itens) e validação estrutural
│   │   ├── use-local-storage.ts  # Leitura/escrita resiliente no localStorage
│   │   └── use-mobile.ts         # Detecção de viewport mobile para sidebar
│   ├── lib/
│   │   ├── request.ts            # buildHeadersRecord() (filtra inativos e chaves vazias)
│   │   └── utils.ts              # Utilitários de classe, formatação e validação JSON
│   └── types/
│       ├── api.ts                # Contrato HTTP (ProxyRequestPayload, ProxyResponse, erro)
│       └── app.ts                # Tipos de domínio (HttpMethod, HeaderItem, HistoryItem)
├── vite.config.ts                # Alias @/* e proxy /api -> http://localhost:3001
├── vitest.config.ts              # Projeto Vitest 'web' (jsdom)
├── tsconfig.json                 # Project References (app + node)
├── tsconfig.app.json
├── tsconfig.node.json
└── eslint.config.js
```

### Camadas da arquitetura

| Camada | Arquivos principais | Responsabilidade |
| :--- | :--- | :--- |
| **Orquestração** | [`src/App.tsx`](./src/App.tsx), [`src/main.tsx`](./src/main.tsx) | Mantém o estado da requisição atual, integra o envio ao salvamento automático no histórico e restaura requisições selecionadas na sidebar. |
| **Compositor (`request/`)** | `request-bar.tsx`, `request-tabs.tsx`, `header-item-input.tsx` | Montagem de método (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`), URL, headers dinâmicos e corpo JSON (com validação visual e bloqueio automático quando `method === 'GET'`). |
| **Resposta (`response/`)** | `response-panel.tsx`, `response-content.tsx`, `response-headers.tsx` | Exibe badge semântico por faixa de status (`2xx`–`5xx`), tempo em `ms`, corpo formatado (`JSON.stringify` ou texto puro / vazio), tabela de headers e banners de erro (`400`, `429`, `504`, rede). |
| **Hooks & Persistência** | `use-client-request.ts`, `use-history.ts`, `use-local-storage.ts` | Encapsula o `fetch` para `/api/proxy` e a persistência local com guarda de tipo e política FIFO limitada a `MAX_HISTORY_ITEMS = 50`. |
| **UI Base (`ui/`)** | `button.tsx`, `input.tsx`, `select.tsx`, `tabs.tsx`, `textarea.tsx`, `sidebar.tsx`, `sheet.tsx`, `tooltip.tsx`, `separator.tsx`, `skeleton.tsx` | Componentes de interface desacoplados usando `@base-ui/react` e `class-variance-authority`. |
| **Contratos (`types/`)** | [`src/types/api.ts`](./src/types/api.ts), [`src/types/app.ts`](./src/types/app.ts) | Tipagem estrita do payload/resposta do proxy e das entidades da aplicação. |

## Decisões técnicas e integração

- **Proxy transparente em dev e produção:** o hook [`use-client-request.ts`](./src/hooks/use-client-request.ts) envia sempre para o caminho relativo `/api/proxy`. Em desenvolvimento, [`vite.config.ts`](./vite.config.ts) redireciona `/api/*` para `http://localhost:3001`; em produção, o Fastify serve o build de `dist/` e responde `/api/proxy` na mesma origem.
- **Alias de importação:** `@/*` resolve para `./src/*` tanto no bundler (`vite.config.ts` / `vitest.config.ts`) quanto no TypeScript (`tsconfig.app.json`).
- **Persistência resiliente:** [`use-local-storage.ts`](./src/hooks/use-local-storage.ts) protege leitura e gravação com `try/catch` (evitando falhas com JSON corrompido ou `localStorage` indisponível) e [`use-history.ts`](./src/hooks/use-history.ts) valida cada item carregado da chave `pingdock_history` antes de expô-lo na UI.

> [!NOTE]
> O [`tsconfig.json`](./tsconfig.json) usa **TypeScript Project References** (`"files": []` referenciando [`tsconfig.app.json`](./tsconfig.app.json) e [`tsconfig.node.json`](./tsconfig.node.json)), incluindo a pasta `test/` no escopo da aplicação para validar os matchers do `@testing-library/jest-dom`. Por isso, o `typecheck` utiliza `tsc -b --noEmit`.

## Scripts, build e testes

```bash
pnpm --filter @pingdock/web dev        # Vite dev server em http://localhost:5173
pnpm --filter @pingdock/web lint       # ESLint (--max-warnings 0)
pnpm --filter @pingdock/web typecheck  # tsc -b --noEmit
pnpm --filter @pingdock/web test:run   # Vitest (jsdom + Testing Library)
pnpm --filter @pingdock/web build      # tsc -b && vite build -> dist/
pnpm --filter @pingdock/web preview    # Pré-visualização do build de produção
```

Os testes automatizados utilizam **Vitest**, **jsdom**, **@testing-library/react**, **@testing-library/user-event** e **@testing-library/jest-dom** (com `cleanup()` automático em `afterEach` configurado em [`test/setup.ts`](./test/setup.ts)), cobrindo utilitários, hooks (`use-client-request`, `use-history`, `use-local-storage`), componentes de entrada/resposta/histórico e o fluxo integrado em `App.test.tsx`.
