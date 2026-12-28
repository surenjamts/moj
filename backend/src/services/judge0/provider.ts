import type { Verdict } from "@prisma/client"
import type { Language } from "@moj/shared"
export type Compiler = Language & { id: number; flag?: string }
export type Execution = {
  source: string
  input: string
  timeMs: number
  memoryMb: number
  language: Compiler
}
export type Outcome = {
  verdict: Verdict
  stdout?: string
  compilerMessage?: string
  timeMs?: number
  memoryKb?: number
}
export interface Provider {
  validate?(source: string, customInput?: string | null): string | undefined
  languages(): Promise<Compiler[]>
  submit(items: Execution[]): Promise<string[]>
  poll(tokens: string[]): Promise<Outcome[]>
}
export class ProviderFailure extends Error {
  constructor(public status = 0) {
    super("Judging provider unavailable")
  }
}
