import { Contest } from "@prisma/client"
import { Tx, check } from "../db"
export function finish(c: Contest, registeredAt: Date, virtual: boolean) {
  const start = virtual ? registeredAt : c.start
  const until = c.duration
    ? +start + c.duration * 60000
    : virtual
      ? +start + (+c.end - +c.start)
      : +c.end
  return new Date(virtual ? until : Math.min(until, +c.end))
}
export async function eligible(
  tx: Tx,
  userId: string,
  contestId: string,
  problemId: string,
  virtual: boolean,
  now: Date,
) {
  const pair = await tx.contestProblem.findUnique({
    where: { contestId_problemId: { contestId, problemId } },
    include: { contest: true },
  })
  const entry = await tx.contestParticipant.findUnique({
    where: { contestId_userId_virtual: { userId, contestId, virtual } },
  })
  check(entry && pair, "Registration and a contest problem are required", 403)
  const c = pair.contest
  check(
    (virtual ? now >= c.end : now >= c.start) && now < finish(c, entry.registeredAt, virtual),
    "Outside contest window",
    403,
  )
}
export const visibleScores = () => ({
  OR: [
    { contestId: null },
    {
      contest: {
        is: { OR: [{ freeze: null }, { freeze: { gt: new Date() } }, { end: { lte: new Date() } }] },
      },
    },
  ],
})
