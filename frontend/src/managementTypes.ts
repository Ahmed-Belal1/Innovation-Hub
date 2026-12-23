import type { Card, Detail, Lookup } from './api'

export const priorities = ['High', 'Normal', 'Low'] as const
export type Criteria = Record<'impact'|'feasibility'|'alignment'|'ease', number>
export type Score = Criteria & { priority: typeof priorities[number]; total: number }
export type QueueRow = Pick<Card, 'id'|'author'|'title'|'department'|'created_at'|'category'|'status'|'is_author'> & {
  evaluation: Score | null
  pilot_owner: string | null
  review_on: string | null
}
export type Review = Pick<QueueRow,'pilot_owner'|'review_on'> & {
  idea: Detail
  version: number
  evaluation: (Score & { rationale: string; reviewer: string; updated_at: string }) | null
  decisions: (Detail['history'][number] & {private_note: string | null})[]
  next_stages: string[]
  owners: Lookup[]
  pilot_test: string | null
  outcome: string | null
}
export type Distribution = (Lookup & {count: number})[]
export type Portfolio = {
  total: number; contributors: number; evaluated: number
  stages: Record<string, number>
  categories: Distribution; departments: Distribution
  activity: { idea_id: number; title: string; actor: string; event: string; created_at: string }[]
}
export const queueUrl = (filter: Record<string,string> = {}) =>
  '/manage?' + new URLSearchParams({tab:'queue', ...filter})
