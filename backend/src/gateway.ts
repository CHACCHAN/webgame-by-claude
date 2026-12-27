import { z } from 'zod'
import type { Services } from './http'

const message = z.object({
  content: z.string().catch(''),
  tool_calls: z.array(z.object({
    function: z.object({ name: z.string(), arguments: z.string().catch('{}') }),
  })).catch([]),
})
export type Gateway = Pick<Services, 'config' | 'request'>
export type Call = { name: string, args: Record<string, unknown> }

function argumentsOf(raw: string) {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch { /* Unknown tool arguments are ignored. */ }
  return {}
}

export async function completion(gateway: Gateway, spec: string, body: object, seconds: number, deadline = Infinity) {
  const { config: { llm }, request } = gateway
  if (!llm.enabled) return
  const [model, effort] = spec.split('@', 2)
  const until = Math.min(deadline, performance.now() + seconds * 1000)
  // A gateway may support the model but reject reasoning_effort.
  for (const reasoning_effort of effort ? [effort, undefined] : [undefined]) {
    const ms = Math.floor(until - performance.now())
    if (ms <= 0) return
    try {
      const response = await request(llm.url, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(ms),
        headers: { [llm.keyHeader]: llm.key, Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, reasoning_effort, ...body }),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (response.status === 400 && reasoning_effort) continue
        return
      }
      const data = await response.json() as { choices?: { message: unknown }[] }
      const result = message.safeParse(data?.choices?.[0]?.message)
      if (!result.success) return
      const calls: Call[] = result.data.tool_calls.map(({ function: fn }) => ({
        name: fn.name, args: argumentsOf(fn.arguments),
      }))
      return { model, text: result.data.content, calls }
    } catch {
      // Do not log the response, model prompt, player text, gateway URL or key.
      return
    }
  }
}
