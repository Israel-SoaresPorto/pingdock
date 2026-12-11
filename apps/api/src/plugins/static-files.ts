import { existsSync } from 'node:fs'
import path from 'node:path'
import fastifyStatic from '@fastify/static'
import type { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'

export interface StaticFilesPluginOptions {
  root?: string
}

export const DEFAULT_STATIC_ROOT = path.resolve(
  import.meta.dirname,
  '../../public',
)

const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365

const staticFiles: FastifyPluginAsync<StaticFilesPluginOptions> = async (
  fastify,
  options,
) => {
  const root = path.resolve(options.root ?? DEFAULT_STATIC_ROOT)
  const indexHtmlPath = path.join(root, 'index.html')

  await fastify.register(fastifyStatic, {
    root,
    prefix: '/',
    dotfiles: 'ignore',
    setHeaders(reply, filePath) {
      if (path.basename(filePath) === 'index.html') {
        reply.header('cache-control', 'no-cache')
        return
      }

      const relativePath = path.relative(root, filePath)
      const [firstSegment] = relativePath.split(path.sep)
      if (firstSegment === 'assets') {
        reply.header(
          'cache-control',
          `public, max-age=${ONE_YEAR_IN_SECONDS}, immutable`,
        )
      }
    },
  })

  fastify.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split('?')[0] ?? '/'
    const isApiRoute = pathname === '/api' || pathname.startsWith('/api/')
    const isReadMethod = request.method === 'GET' || request.method === 'HEAD'
    const hasFileExtension = path.posix.extname(pathname) !== ''
    const hasHiddenSegment = pathname
      .split('/')
      .some((segment) => segment.startsWith('.'))

    if (
      isReadMethod &&
      !isApiRoute &&
      !hasFileExtension &&
      !hasHiddenSegment &&
      existsSync(indexHtmlPath)
    ) {
      return reply.code(200).sendFile('index.html')
    }

    return reply.code(404).send({ error: 'Rota não encontrada.' })
  })
}

export const staticFilesPlugin = fp(staticFiles, {
  name: 'static-files',
  fastify: '5.x',
})