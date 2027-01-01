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
interface Catalog {
  validate?(source: string, customInput?: string | null): string | undefined
  languages(): Promise<Compiler[]>
}
export type Program = (test: Pick<Execution, "input" | "timeMs" | "memoryMb">) => Promise<Outcome>
export interface LocalProvider extends Catalog {
  compile(source: string, language: Compiler): Promise<Program | (Outcome & { verdict: "CE" })>
}
export interface Provider extends Catalog {
  submit(items: Execution[]): Promise<string[]>
  poll(tokens: string[]): Promise<Outcome[]>
}
export class ProviderFailure extends Error {
  constructor(public status = 0) {
    super("Judging provider unavailable")
  }
}
