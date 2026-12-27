import { expect, test } from 'bun:test'

// Docker sends SIGTERM to the watched development process as well as the plain Bun server.
for (const watch of [false, true]) {
  test(`the ${watch ? 'watched' : 'standalone'} API exits cleanly on SIGTERM`, async () => {
    const child = Bun.spawn([process.execPath, '--no-env-file', ...(watch ? ['--watch'] : []), 'src/server.ts'], {
      env: { APP_ENV: 'testing', HOST: '127.0.0.1', PORT: '0', DB_HOST: '127.0.0.1', DB_PORT: '1' },
      stdout: 'pipe', stderr: 'ignore',
    })
    // An orphaned watcher could otherwise keep the test run open after a failure.
    const deadline = setTimeout(() => child.kill('SIGKILL'), 8000)
    try {
      const output = child.stdout.getReader()
      const decoder = new TextDecoder()
      let line = ''
      while (!line.includes('\n')) {
        const { value, done } = await output.read()
        if (done) break
        line += decoder.decode(value)
      }
      const port = Number(line.match(/listening on port (\d+)/)?.[1])
      expect(port).toBeGreaterThan(0)
      const response = await fetch(`http://127.0.0.1:${port}/up`)
      expect(await response.json()).toEqual({ status: 'ok' })
      child.kill('SIGTERM')
      expect(await child.exited).toBe(0)
    } finally {
      clearTimeout(deadline)
      if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
      await child.exited
    }
  }, 12000)
}
