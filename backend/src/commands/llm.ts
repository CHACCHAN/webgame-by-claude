import { settings } from '../config'
import type { Gateway } from '../gateway'

export async function checkModels({ config: { llm, desk }, request }: Gateway, print = console.log) {
  if (!llm.enabled) {
    print('No gateway configured. The game uses its own lines.')
    return 0
  }
  try {
    const response = await request(llm.url.replace(/\/chat\/completions$/, '/models'), {
      headers: { [llm.keyHeader]: llm.key, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) {
      print('The model list returned HTTP ' + response.status)
      return 1
    }
    const { data } = await response.json() as { data: { id: string }[] }
    const offered = new Set(data.map(model => model.id))
    let status = 0
    for (const [group, specs] of Object.entries({ taunt: llm.taunt, decision: llm.decide, desk: desk.models })) {
      for (const spec of specs) {
        const available = offered.has(spec.split('@')[0])
        if (!available) status = 1
        print([group.padEnd(16), spec.padEnd(32), available ? 'listed' : 'NOT LISTED'].join(' '))
      }
    }
    return status
  } catch {
    print('The gateway did not supply a model list.')
    return 1
  }
}

if (import.meta.main) process.exitCode = await checkModels({ config: settings(), request: fetch })
