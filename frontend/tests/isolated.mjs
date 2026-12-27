import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { preview } from 'vite'

// No fallback to the real server. All writes go to the child process's temporary SQLite file.
export async function isolatedPreview({live = false, groq = false} = {}) {
  const args = ['-B','-m','backend.tests.browser_api']
  if (live) args.push('--live')
  if (groq) args.push('--groq')
  const child = spawn(resolve('../.venv/Scripts/python.exe'), args, {
    cwd: resolve('..'), windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'],
  })
  const closed = once(child, 'close')
  const origin = await Promise.race([
    once(child.stdout, 'data').then(([line]) => line.toString().trim()),
    closed.then(() => ''),
  ])
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) {
    child.stdin.end()
    throw new Error('Cannot reach temporary API')
  }
  let web
  try {
    web = await preview({
      configFile: false, envDir: false,
      preview: { host: '127.0.0.1', port: 4180, proxy: { '/api': origin } },
    })
    return {
      base: 'http://127.0.0.1:' + web.httpServer.address().port,
      close: async () => {
        child.stdin.end()
        await web.close()
        await closed
      },
    }
  } catch (error) {
    child.stdin.end()
    throw error
  }
}
