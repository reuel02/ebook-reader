// Testa a nuvem contra um Supabase de verdade, rodando em Docker neste computador.
// Uso: npm run e2e:cloud -- --project=celular
import { execFileSync } from 'node:child_process'

const cli = process.env.SUPABASE_CLI?.split(' ') ?? ['npx', '--yes', 'supabase@3.8.0']
// Só o banco, o login, a API e o armazenamento.
const UNUSED =
  'realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta,mailpit'

const run = (command, args, options) =>
  execFileSync(command, args, { stdio: 'inherit', ...options })
const supabase = (args, options) => run(cli[0], [...cli.slice(1), ...args], options)

supabase(['start', '-x', UNUSED])
const status = JSON.parse(
  supabase(['status', '-o', 'json'], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }),
)
const env = {
  ...process.env,
  VITE_SUPABASE_URL: status.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
}
try {
  run('npm', ['run', 'build'], { env })
  run('npx', ['playwright', 'test', ...process.argv.slice(2)], { env })
} catch (error) {
  process.exit(error.status ?? 1)
}
