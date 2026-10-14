import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export default function cleanup() {
  execFileSync(
    'uv',
    ['run', 'python', 'frontend/tests/serve_backend.py', '--cleanup'],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      stdio: 'pipe',
    },
  )
}
