# PingDock

Aplicação web minimalista para testar endpoints HTTP/REST diretamente pelo navegador sem restrições de CORS, utilizando um proxy seguro em Fastify, histórico local persistente e empacotamento em uma única imagem Docker.

## Principais recursos

- **Compositor de requisições:** suporte aos métodos `GET`, `POST`, `PUT`, `PATCH` e `DELETE`, barra de URL com envio por tecla `Enter` ou botão e bloqueio de envios duplicados durante o carregamento.
- **Headers dinâmicos e Body JSON:** lista interativa de pares `chave / valor` com ativação individual por checkbox e editor de corpo JSON com validação prévia (desabilitado automaticamente para `GET`).
- **Painel de resposta:** badge semântico de status (`2xx`, `3xx`, `4xx`, `5xx`), medição de latência em milissegundos (`ms`), formatação automática para JSON, suporte a texto puro e respostas vazias (`204 No Content`), além de inspeção dos headers retornados.
- **Histórico local persistente:** armazenamento automático das últimas 50 requisições no `localStorage` (política FIFO), com restauração completa dos campos ao clicar em um item, remoção individual e limpeza total.
- **Deploy unificado:** em produção, o mesmo servidor Fastify entrega os arquivos estáticos do frontend React em `/` e atende o proxy em `POST /api/proxy`.

## Arquitetura do monorepo

O repositório é gerenciado com **pnpm workspaces** (`apps/*`), separando a interface web (`@pingdock/web`) e o servidor proxy/estáticos (`@pingdock/api`).

```mermaid
flowchart LR
    subgraph Dev["Desenvolvimento"]
        B1["Navegador"] -->|"HTTP :5173"| W1["Vite Dev Server (@pingdock/web)"]
        W1 -->|"/api/* proxy"| A1["Fastify (:3001 - @pingdock/api)"]
        A1 -->|"fetch() validado"| E1["API Externa"]
    end

    subgraph Prod["Produção / Docker"]
        B2["Navegador"] -->|"HTTP :3000"| A2["Fastify (:3000 - @pingdock/api)"]
        A2 -->|"/ -> @fastify/static"| S2["Build React (public/)"]
        A2 -->|"POST /api/proxy"| E2["API Externa"]
    end
```

### Workspaces

| Pacote | Diretório | Stack principal | Documentação |
| :--- | :--- | :--- | :--- |
| `@pingdock/web` | [`apps/web`](./apps/web) | React 19, Vite 8, TypeScript 6, Tailwind CSS v4, Base UI | [apps/web/README.md](./apps/web/README.md) |
| `@pingdock/api` | [`apps/api`](./apps/api) | Node.js 24, Fastify 5, TypeScript 6 (`NodeNext` ESM) | [apps/api/README.md](./apps/api/README.md) |

### Estrutura do repositório

```text
pingdock/
├── .github/workflows/ci.yml   # Pipeline de lint, typecheck, testes, build e Docker smoke test
├── apps/
│   ├── api/                   # Backend Fastify (proxy anti-SSRF, rate limit e estáticos em produção)
│   └── web/                   # Frontend React + Vite + Tailwind CSS
├── docs/                      # Documentação técnica e escopo de implementação
├── Dockerfile                 # Build multi-stage (builder + runner não-root)
├── .dockerignore
├── package.json               # Scripts unificados do monorepo
├── pnpm-workspace.yaml
└── vitest.config.ts           # Orquestração de testes e cobertura (api + web)
```

## Segurança do proxy

> [!IMPORTANT]
> Como o backend atua como proxy HTTP para URLs informadas pelo cliente, todas as chamadas externas passam por camadas obrigatórias de validação em [`apps/api`](./apps/api/README.md):
> - **Anti-SSRF:** aceita apenas protocolos `http:` e `https:`, bloqueia hostnames internos (`localhost`, `*.localhost`, `*.local`, `*.internal`, `0.0.0.0`), resolve DNS via `dns.lookup(hostname, { all: true, verbatim: true })` antes do `fetch` e rejeita em modo *fail-closed* qualquer faixa privada/reservada IPv4 ou IPv6 (incluindo endereços IPv4-mapeados como `::ffff:127.0.0.1`).
> - **Sem redirecionamentos automáticos:** `fetch` executa com `redirect: 'manual'`.
> - **Timeout e limites:** `AbortSignal.timeout(10_000)` por chamada externa, limite padrão de `1 MB` no corpo da requisição e rate limit de `60 req/min` por IP no escopo `/api`.
> - **Isolamento de produção:** a variável `ALLOW_LOCALHOST` é ignorada quando `NODE_ENV=production`.

## Execução local

### Pré-requisitos

- **Node.js** `24+`
- **pnpm** `10.23.0` (`corepack enable` para ativar a versão definida em `packageManager`)

### Instalação e desenvolvimento

```bash
# Instalar dependências do monorepo
pnpm install

# Subir frontend (porta 5173) e backend (porta 3001) em paralelo
pnpm dev
```

Também é possível iniciar os workspaces separadamente:

```bash
pnpm dev:web   # Frontend em http://localhost:5173 (proxy /api -> http://localhost:3001)
pnpm dev:api   # Backend em http://localhost:3001
```

### Variáveis de ambiente

O servidor da API carrega automaticamente um arquivo `.env` na raiz (quando existir) via `--env-file-if-exists=../../.env`.

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Quando `production`, ativa `trustProxy`, habilita `@fastify/static` para servir o frontend e altera a porta padrão para `3000`. |
| `PORT` | `3001` (dev) / `3000` (prod) | Porta HTTP escutada pelo Fastify em `0.0.0.0`. |
| `ALLOW_LOCALHOST` | `false` | Quando `true` (apenas fora de `production`), libera chamadas do proxy para `localhost`, `*.localhost`, `127.0.0.1` e `::1` em testes locais. |

## Qualidade, testes e build

Todos os checks podem ser executados a partir da raiz do monorepo:

| Comando | Descrição |
| :--- | :--- |
| `pnpm lint` | Executa ESLint (`--max-warnings 0`) em `web` e `api`. |
| `pnpm typecheck` | Valida tipos TypeScript (`tsc -b --noEmit` no `web`, `tsc --noEmit` no `api`). |
| `pnpm test` | Executa o Vitest em modo watch para os projetos `api` e `web`. |
| `pnpm test:run` | Executa toda a suíte de testes uma única vez. |
| `pnpm test:api` | Executa apenas os testes do backend (`@pingdock/api`). |
| `pnpm test:web` | Executa apenas os testes do frontend (`@pingdock/web`). |
| `pnpm test:coverage` | Gera relatório de cobertura (`@vitest/coverage-v8`) para os dois projetos. |
| `pnpm build` | Compila `@pingdock/web` (`apps/web/dist`) e `@pingdock/api` (`apps/api/dist`). |

## Docker (produção)

Construa e execute a imagem unificada localmente na porta `3000`:

```bash
# Construir a imagem multi-stage
docker build -t pingdock:latest .

# Iniciar o container em produção
docker run -d -p 3000:3000 --name pingdock pingdock:latest
```

Com o container em execução:

- **Interface web:** `http://localhost:3000`
- **Health check:** `GET http://localhost:3000/health`
- **Endpoint proxy:** `POST http://localhost:3000/api/proxy`
