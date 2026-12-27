import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { openCars, openTracks, version } from './catalog'
import { car, conditions, track } from './presence'
import { kinds, severities } from './reports'

const valid = <T>(schema: z.ZodType<T>) => schema.optional().catch(undefined)
const accepted = z.object({
  version: valid(z.string().regex(/^\d{1,3}\.\d{1,3}\.\d{1,4}$/)),
  course: valid(track), vehicle: valid(car), tod: valid(conditions),
  mode: valid(z.enum(['time_attack', 'rival', 'ghost', 'online'])),
  quality: valid(z.enum(['low', 'medium', 'high', 'ultra'])), backend: valid(z.enum(['webgpu', 'webgl2'])),
  software: valid(z.boolean()), upscale: valid(z.boolean()),
  upscale_mode: valid(z.enum(['native', 'ultra', 'quality', 'balanced', 'performance'])),
  scale: valid(z.int().min(10).max(100)), w: valid(z.int().min(1).max(20000)), h: valid(z.int().min(1).max(20000)),
  dpr: valid(z.int().min(25).max(800)), touch: valid(z.boolean()), pad: valid(z.boolean()),
  gpu: valid(z.string().regex(/^[A-Za-z0-9 ()\[\]/.,:_+-]{1,96}$/)),
  lang: valid(z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/i)),
})

function browser(agent: string) {
  const browsers = {
    Edge: /Edg(?:e|A|iOS)?\/(\d+)/, Opera: /OPR\/(\d+)/, Firefox: /(?:Firefox|FxiOS)\/(\d+)/,
    Chrome: /(?:Chrome|CriOS)\/(\d+)/, Safari: /Version\/(\d+)[\d.]* (?:Mobile\/\S+ )?Safari/,
  }
  const systems = {
    Android: /Android/, iOS: /iPhone|iPad|iPod/, Windows: /Windows/, ChromeOS: /CrOS/,
    macOS: /Mac OS X|Macintosh/, Linux: /Linux|X11/,
  }
  let family = 'other'
  for (const [name, pattern] of Object.entries(browsers)) {
    const match = pattern.exec(agent)
    if (!match) continue
    family = name + ' ' + Math.min(Number(match[1]), 9999)
    break
  }
  const system = Object.entries(systems).find(([, re]) => re.test(agent))?.[0] ?? 'other'
  return family + ' / ' + system
}

export function deskFacts(raw: unknown, agent?: string) {
  const { version: client, ...details } = accepted.parse(raw ?? {})
  return { client, ...details, ua: agent ? browser(agent) : undefined }
}

export type Facts = ReturnType<typeof deskFacts>
let context: string | undefined
export function instructions(facts: Facts) {
  context ??= readFileSync('resources/desk/rules.md', 'utf8').trim() +
    '\n\n# ゲームの知識\n' + readFileSync('resources/desk/knowledge.md', 'utf8').trim()
  const quality = { low: '低', medium: '中', high: '高', ultra: '最高' }
  // Never interpolate raw conversation text, the supplied GPU string or the user agent here.
  const lines = {
    ゲームのバージョン: version,
    描画方式: facts.backend && (facts.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'),
    グラフィック品質: facts.quality && quality[facts.quality],
    アップスケーリング: facts.upscale === undefined ? undefined : facts.upscale ? 'オン' : 'オフ',
    最後に選んでいたコース: facts.course && openTracks.get(facts.course)?.name,
    最後に選んでいた車両: facts.vehicle && openCars.get(facts.vehicle)?.name,
    画面: facts.w && facts.h && facts.w + '×' + facts.h,
    操作: facts.touch === undefined ? undefined : facts.touch ? 'タッチ（スマホ・タブレット）' : 'キーボード・ゲームパッド',
    ブラウザ: facts.ua,
  }
  return context + '\n\n# プレイヤーの環境\n' +
    Object.entries(lines).map(([k, v]) => '- ' + k + '　' + (v ?? '不明')).join('\n')
}

export const reportTool = { type: 'function', function: {
  name: 'file_report', description: '不具合の報告・要望・その他の連絡を、開発者が読む記録に残す。',
  parameters: { type: 'object', required: ['kind', 'title', 'body'], properties: {
    kind: { type: 'string', enum: kinds, description: 'bug=不具合、request=要望、other=その他の連絡' },
    title: { type: 'string', description: '内容がひと目で分かる題（80文字まで）' },
    body: { type: 'string', description: '場所・車両・操作・現象・期待した結果。事実だけを2000文字以内にまとめる。' },
    severity: { type: 'string', enum: severities, description: 'high=遊べない、medium=遊べるが困る、low=小さな違和感' },
  } },
} }
