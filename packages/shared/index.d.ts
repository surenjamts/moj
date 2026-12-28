export type Role = "ADMIN" | "MODERATOR" | "STUDENT"
export type User = { id: string; handle: string; role: Role }
export type Statement = {
  lang: "mn" | "en"
  title: string
  body: string
  input: string
  output: string
  constraints: string
}
export type Sample = { input: string; output: string; explanation: string }
export type Group = {
  name: string
  points: number
  rule: "ALL" | "PER_TEST"
  requires: string[]
  count: number
  id?: string
}
export type Problem = {
  id: string
  published: boolean
  demo: boolean
  difficulty: number
  timeMs: number
  memoryMb: number
  maxScore: number
  binary: boolean
  checker: "EXACT" | "FLOAT" | "TOKENS"
  tolerance: number
  samples: Sample[]
  statements: Statement[]
  source: { attribution: string; url: string; originalContest: string }
  tags: string[]
  editorial: string
  groups: Group[]
  ready: boolean
  solved: number
  status?: string
}
export type Contest = {
  id: string
  name: string
  year: string
  round: string
  province: string
  district: string
  grade: string
  start: string
  end: string
  duration: number | null
  freeze: string | null
  format: "IOI" | "ICPC"
  attribution: string
  url: string
  documents: { name: string; url: string }[]
  results: string
  demo: boolean
  problemIds: string[]
  problems: Problem[]
  participants: number
  entries: { virtual: boolean; registeredAt: string }[]
}
export type Language = { name: string; compiler: string }
export type Submission = {
  id: number
  user: { handle: string }
  problemId: string
  contestId: string | null
  virtual: boolean
  mock: boolean
  language: string
  compiler: string
  createdAt: string
  verdict: string
  custom: boolean
  source?: string
  customInput?: string
  result?: {
    score: number
    maxScore: number
    timeMs?: number
    memoryKb?: number
    groups: { name: string; score: number; max: number }[]
    compilerMessage?: string
    customOutput?: string
  }
}
export type Standing = {
  handle: string
  score: number
  penalty: number
  cells: Record<string, { score: number; wrong: number; solved: boolean; minutes: number }>
}
