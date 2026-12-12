# @pingdock/api

Backend HTTP do [PingDock](../../README.md), construído com **Fastify 5**, **Node.js 24** e **TypeScript 6** (`NodeNext` / ESM). Atua como proxy HTTP seguro (`POST /api/proxy`) com proteção anti-SSRF e rate limiting, expõe o health check (`GET /health`) e, em produção, serve o build estático do frontend via `@fastify/static`.

## Arquitetura e fluxo de requisição

A aplicação desacopla a criação da instância Fastify ([`src/app.ts`](./src/app.ts)) da inicialização do servidor ([`src/server.ts`](./src/server.ts)):

- **`buildApp(options)` (`src/app.ts`):** monta a instância Fastify com limite de payload de `1 MB`, registra o tratamento global de erros, a rota `/health`, o plugin encapsulado `/api` e, opcionalmente, os arquivos estáticos. Esse formato permite testar toda a aplicação via `app.inject()` sem abrir porta TCP e injetar mocks de DNS/rate limit.
- **Bootstrap (`src/server.ts`):** lê `NODE_ENV`, `PORT` e `ALLOW_LOCALHOST`, habilita `trustProxy` e estáticos em produção, faz bind em `0.0.0.0` e trata sinais `SIGINT`/`SIGTERM` para *graceful shutdown* (`app.close()`).

```mermaid
flowchart TD
    Req["Requisição HTTP"] --> Err["errorHandlerPlugin (global)"]
    Err --> Route{"Rota"}

    Route -->|"GET /health"| Health["200 { status: 'ok' }"]
    Route -->|"POST /api/proxy"| RL["rateLimitPlugin (escopo /api)"]
    Route -->|"Outras rotas (produção)"| Static["staticFilesPlugin (@fastify/static)"]

    RL --> Schema["Validação JSON Schema (method, url, headers, body)"]
    Schema --> SSRF["validateTargetUrl() — protocolo + host + DNS all:true"]
    SSRF --> Prep["sanitizeHeaders() + prepareRequestBody()"]
    Prep --> Fetch["fetch(..., { redirect: 'manual', AbortSignal.timeout(10_000) })"]
    Fetch --> Parse["parseResponseData() + medição durationMs"]
    Parse --> Ok["200 OK { status, statusText, durationMs, headers, data }"]

    Static -->|"Arquivo existe"| Asset["Arquivo estático (cache por tipo)"]
    Static -->|"404 GET/HEAD SPA"| Spa["200 index.html"]
    Static -->|"404 /api/*, dotfile ou extensão"| NotFound["404 { error }"]
```

## Estrutura de módulos

```text
apps/api/
├── src/
│   ├── app.ts                    # Factory buildApp() e composição de plugins/rotas
│   ├── server.ts                 # Entrypoint, leitura de env vars e graceful shutdown
│   ├── security.ts               # Anti-SSRF (protocolo, hostnames, DNS lookup e faixas IPv4/IPv6)
│   ├── errors/
│   │   └── proxy-error.ts        # Classe ProxyError e códigos semânticos
│   ├── plugins/
│   │   ├── error-handler.ts      # Normalização de erros para { error }
│   │   ├── rate-limit.ts         # @fastify/rate-limit encapsulado em /api
│   │   └── static-files.ts       # @fastify/static + fallback SPA (produção)
│   └── routes/
│       └── proxy.ts              # Endpoint POST /api/proxy
├── tsconfig.json                 # Typecheck completo (inclui *.test.ts)
├── tsconfig.build.json           # Build de produção (exclui *.test.ts e *.spec.ts)
├── eslint.config.ts
├── vitest.config.ts
└── package.json
```

| Módulo | Responsabilidade |
| :--- | :--- |
| [`src/app.ts`](./src/app.ts) | Configura Fastify (`bodyLimit: 1024 * 1024`), registra `errorHandlerPlugin`, `/health`, `proxyRoutes` (`prefix: '/api'`) e `staticFilesPlugin` quando `options.staticFiles` está ativo. |
| [`src/server.ts`](./src/server.ts) | Define portas padrão (`3001` dev / `3000` prod), ativa `staticFiles: isProduction`, restringe `allowLocalhost` a ambientes não-produção e gerencia `SIGINT`/`SIGTERM`. |
| [`src/security.ts`](./src/security.ts) | Valida URL, protocolos, hostnames bloqueados e todos os endereços IP retornados por `dns.lookup(hostname, { all: true, verbatim: true })`. |
| [`src/routes/proxy.ts`](./src/routes/proxy.ts) | Plugin encapsulado (`encapsulate: true`) com `rateLimitPlugin`, validação por JSON Schema, remoção de headers *hop-by-hop*, `fetch` com timeout (`10_000 ms`), leitura segura do corpo e encapsulamento de status externos `2xx`–`5xx` em `200 OK`. |
| [`src/plugins/error-handler.ts`](./src/plugins/error-handler.ts) | Converte `ProxyError`, erros de validação Fastify (`400`), `FST_ERR_CTP_BODY_TOO_LARGE` (`413`), erros `4xx` e falhas inesperadas (`500`) no formato `{ error: string }`. |
| [`src/plugins/rate-limit.ts`](./src/plugins/rate-limit.ts) | Registra `@fastify/rate-limit` (padrão `60` req / `1 minute`) dentro do escopo encapsulado de `/api`, sem afetar `/health` ou arquivos estáticos. |
| [`src/plugins/static-files.ts`](./src/plugins/static-files.ts) | Serve `DEFAULT_STATIC_ROOT` (`../../public` relativo a `import.meta.dirname`) com `dotfiles: 'ignore'`, `cache-control: no-cache` para `index.html`, cache imutável (`31536000s`) para `assets/*` e fallback SPA seguro em `setNotFoundHandler`. |
| [`src/errors/proxy-error.ts`](./src/errors/proxy-error.ts) | Define `ProxyError` com `statusCode` e `code` (`INVALID_URL`, `SSRF_BLOCKED`, `DNS_RESOLUTION_FAILED`, `UPSTREAM_TIMEOUT`, `UPSTREAM_ERROR`). |

## Camadas de segurança

### Proteção anti-SSRF (`src/security.ts`)

1. **Protocolos:** permite exclusivamente `http:` e `https:`.
2. **Hostnames bloqueados:** rejeita `localhost`, `0.0.0.0`, `*.localhost`, `*.local` e `*.internal`, após normalização (remoção de colchetes IPv6, lowercase e pontos finais).
3. **Resolução DNS e validação *fail-closed*:** IPs literais são validados diretamente; domínios são resolvidos com `dns.lookup(hostname, { all: true, verbatim: true })` antes do `fetch`, e a requisição é bloqueada se **qualquer** IP retornado for privado/reservado ou não reconhecido.
4. **Faixas bloqueadas:**
   - **IPv4:** `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8`, `169.254.0.0/16` (link-local / cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15` e `224.0.0.0/4+` (multicast/reservado).
   - **IPv6:** `::`, `::1`, `::/96`, endereços IPv4-mapeados `::ffff:0:0/96` (ex.: `::ffff:127.0.0.1`), `fc00::/7` (ULA), `fe80::/10` (link-local), `fec0::/10`, `ff00::/8` e `2002::/16` (6to4 embutido).

> [!WARNING]
> A variável `ALLOW_LOCALHOST=true` libera apenas hosts de loopback (`localhost`, `*.localhost`, `127.0.0.1`, `::1`) para testes locais e é **automaticamente desativada** quando `NODE_ENV=production`.

### Proteções de transporte no proxy (`src/routes/proxy.ts`)

- **Headers filtrados (*hop-by-hop*):** `connection`, `content-length`, `host`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `transfer-encoding`, `upgrade`.
- **Redirecionamentos:** `redirect: 'manual'` impede redirecionamentos automáticos para endereços internos.
- **Timeout:** `AbortSignal.timeout(10_000)` encerra chamadas lentas retornando `504`.
- **Rate limit e payload:** `60 req/min` por IP no escopo `/api` (`429`) e limite de `1 MB` no corpo (`413`).

## Contrato HTTP

### `GET /health`

Retorna `200 OK` com `{ "status": "ok" }` (fora do rate limit de `/api`).

### `POST /api/proxy`

**Payload de entrada:**

```json
{
  "method": "POST",
  "url": "https://jsonplaceholder.typicode.com/posts",
  "headers": {
    "Content-Type": "application/json"
  },
  "body": {
    "title": "Teste"
  }
}
```

- `method`: `'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'` (obrigatório).
- `url`: string não vazia (obrigatória).
- `headers`: `Record<string, string>` (opcional).
- `body`: qualquer valor JSON ou texto; ignorado em `GET` (opcional). Quando objeto, adiciona `content-type: application/json` caso não exista.

**Resposta encapsulada (`200 OK`):**

Mesmo quando a API externa responde `4xx` ou `5xx`, o proxy retorna `200 OK` com o status real no corpo:

```json
{
  "status": 201,
  "statusText": "Created",
  "durationMs": 245,
  "headers": {
    "content-type": "application/json; charset=utf-8"
  },
  "data": {
    "id": 101,
    "title": "Teste"
  }
}
```

Respostas sem corpo (como `204 No Content`) retornam `"data": null`; respostas não-JSON retornam `"data"` como `string`.

**Respostas de erro do próprio proxy:**

| Status HTTP | Situação | Formato |
| :--- | :--- | :--- |
| `400` | Payload inválido, URL/protocolo inválido, bloqueio SSRF ou falha de DNS | `{ "error": "..." }` |
| `404` | Rota inexistente (incluindo `/api/*` e dotfiles em produção) | `{ "error": "Rota não encontrada." }` |
| `413` | Corpo maior que `1 MB` | `{ "error": "..." }` |
| `429` | Rate limit excedido em `/api/*` | `{ "statusCode": 429, "error": "Too Many Requests", "message": "..." }` |
| `502` | Falha de conexão com o servidor de destino | `{ "error": "..." }` |
| `504` | Timeout de `10s` excedido | `{ "error": "..." }` |

## Scripts, build e testes

> [!NOTE]
> Como o pacote usa `"type": "module"` com `"moduleResolution": "NodeNext"`, imports internos entre arquivos `.ts` devem manter a extensão `.js` (ex.: `import { buildApp } from './app.js'`).

```bash
pnpm --filter @pingdock/api dev        # Inicia com tsx watch (porta 3001 por padrão)
pnpm --filter @pingdock/api lint       # ESLint (--max-warnings 0)
pnpm --filter @pingdock/api typecheck  # tsc --noEmit (valida src/ e *.test.ts)
pnpm --filter @pingdock/api test:run   # Vitest (environment: 'node')
pnpm --filter @pingdock/api build      # tsc -p tsconfig.build.json (exclui *.test.ts de dist/)
pnpm --filter @pingdock/api start      # Executa dist/server.js com Node.js
```

Os testes cobrem validação anti-SSRF (`security.test.ts`), tratamento de erros (`error-handler.test.ts`), janela e limite do rate limit com timers falsos (`rate-limit.test.ts`), entrega de estáticos e fallback SPA (`static-files.test.ts`) e fluxo integrado de `POST /api/proxy` via `app.inject()` com mocks de `fetch` e `dns.lookup` (`server.test.ts`).
