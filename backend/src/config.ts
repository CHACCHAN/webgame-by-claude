import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const cut = (value: string, chars: number) => Array.from(value).slice(0, chars).join('')
export const chars = (value: string) => Array.from(value).length

function line(text: string, max: number) {
  return cut(text.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').trim(), max)
}

export function settings(env: Record<string, string | undefined> = process.env) {
  const value = (key: string, fallback = '') => env[key]?.trim() ?? fallback
  const models = (key: string, fallback: string) => value(key, fallback).split(',').map(s => s.trim()).filter(Boolean)
  const positive = (key: string, fallback: number) => {
    const n = Number(env[key])
    return Number.isFinite(n) && n > 0 ? n : fallback
  }
  const flag = (key: string, fallback: boolean) => /^(true|yes|on|1)$/i.test(value(key, String(fallback)))
  const realtimeValue = (name: 'key' | 'secret') => {
    if (env.TOUGE_SECRETS) return readFileSync(join(env.TOUGE_SECRETS, 'realtime-' + name), 'utf8').trim()
    return value('REALTIME_' + name.toUpperCase()) || value('REVERB_APP_' + name.toUpperCase())
  }
  const auth = {
    base: value('AUTHENTIK_BASE_URL').replace(/\/+$/, ''),
    client: value('AUTHENTIK_CLIENT_ID'),
    secret: value('AUTHENTIK_CLIENT_SECRET'),
    redirect: value('AUTHENTIK_REDIRECT_URI'),
    seconds: Math.max(1, Math.floor(positive('AUTH_SESSION_DAYS', 30))) * 86400,
  }
  const key = realtimeValue('key')
  const secret = realtimeValue('secret')
  const url = value('LLM_API_URL').replace(/\/+$/, '')
  const llm = {
    url: !url || url.endsWith('/chat/completions') ? url : url + '/chat/completions',
    key: value('LLM_API_KEY'),
    keyHeader: value('LLM_KEY_HEADER', 'X-Gravitee-Api-Key'),
    taunt: models('LLM_TAUNT_MODELS', 'sarashina3-mini,deepseek-v4.1-flash@low'),
    decide: models('LLM_DECIDE_MODELS', 'sarashina3-mini,deepseek-v4.1-flash@low'),
    tauntTimeout: positive('LLM_TAUNT_TIMEOUT', 6),
    decideTimeout: positive('LLM_DECIDE_TIMEOUT', 2.5),
  }
  const links = value('ABOUT_LINKS').split(',').flatMap(s => {
    const [name, url] = s.split('|').map(s => s.trim())
    const label = line(name, 40)
    return label && url && /^https?:\/\/[^\s<>"']{4,300}$/i.test(url) ? [{ label, url }] : []
  }).slice(0, 6)
  return {
    trustProxy: flag('TRUST_PROXY', false),
    auth: { ...auth, enabled: !!(auth.base && auth.client && auth.secret) },
    realtime: { key, secret, enabled: !!(key && secret) && flag('REALTIME_ENABLED', true) },
    llm: { ...llm, enabled: !!(llm.key && llm.url) },
    about: {
      creator: line(value('ABOUT_CREATOR'), 60) || 'Touge Nocturne Project',
      note: line(value('ABOUT_CREATOR_NOTE'), 400),
      links,
    },
    desk: {
      enabled: flag('DESK_ENABLED', true),
      models: models('LLM_DESK_MODELS', 'deepseek-v4.1-flash,gemini-3.8-flash'),
      effort: value('LLM_DESK_EFFORT', 'high'),
      maxTokens: positive('LLM_DESK_MAX_TOKENS', 6000),
      timeout: positive('LLM_DESK_TIMEOUT', 20),
      concurrent: positive('DESK_CONCURRENT', 4),
      chatPerMinute: positive('DESK_CHAT_PER_MINUTE', 12),
      chatPerDay: positive('DESK_CHAT_PER_DAY', 120),
      chatTotalPerDay: positive('DESK_CHAT_TOTAL_PER_DAY', 3000),
      reportsPerHour: positive('DESK_REPORTS_PER_HOUR', 6),
      dir: value('DESK_REPORT_DIR') || value('DESK_DIR') || 'storage/app/desk',
      maxBytes: 5 * 1024 * 1024,
      keepFiles: 4,
    },
  }
}

export type Config = ReturnType<typeof settings>
