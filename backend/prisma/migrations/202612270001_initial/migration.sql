-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('STUDENT', 'MODERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "Verdict" AS ENUM ('PENDING', 'COMPILING', 'RUNNING', 'AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'OLE', 'IE', 'PARTIAL', 'EXECUTED');

-- CreateEnum
CREATE TYPE "Rule" AS ENUM ('ALL', 'PER_TEST');

-- CreateEnum
CREATE TYPE "Checker" AS ENUM ('EXACT', 'TOKENS', 'FLOAT');

-- CreateEnum
CREATE TYPE "Format" AS ENUM ('IOI', 'ICPC');

-- CreateEnum
CREATE TYPE "Stage" AS ENUM ('WAITING', 'ACTIVE', 'DONE');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'STUDENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "hash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "Problem" (
    "id" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "difficulty" INTEGER NOT NULL,
    "timeMs" INTEGER NOT NULL,
    "memoryMb" INTEGER NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "binary" BOOLEAN NOT NULL DEFAULT false,
    "checker" "Checker" NOT NULL,
    "tolerance" DOUBLE PRECISION NOT NULL,
    "samples" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Problem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProblemStatement" (
    "problemId" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "output" TEXT NOT NULL,
    "constraints" TEXT NOT NULL,

    CONSTRAINT "ProblemStatement_pkey" PRIMARY KEY ("problemId","lang")
);

-- CreateTable
CREATE TABLE "ProblemSource" (
    "problemId" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "originalContest" TEXT NOT NULL,

    CONSTRAINT "ProblemSource_pkey" PRIMARY KEY ("problemId")
);

-- CreateTable
CREATE TABLE "Editorial" (
    "problemId" TEXT NOT NULL,
    "body" TEXT NOT NULL,

    CONSTRAINT "Editorial_pkey" PRIMARY KEY ("problemId")
);

-- CreateTable
CREATE TABLE "Tag" (
    "name" TEXT NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "Subtask" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "rule" "Rule" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "Subtask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubtaskDependency" (
    "childId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,

    CONSTRAINT "SubtaskDependency_pkey" PRIMARY KEY ("childId","parentId")
);

-- CreateTable
CREATE TABLE "TestCase" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "output" TEXT NOT NULL,

    CONSTRAINT "TestCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Submission" (
    "id" SERIAL NOT NULL,
    "requestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "contestId" TEXT,
    "virtual" BOOLEAN NOT NULL DEFAULT false,
    "mock" BOOLEAN NOT NULL,
    "language" TEXT NOT NULL,
    "compiler" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "customInput" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verdict" "Verdict" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubmissionResult" (
    "submissionId" INTEGER NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "groups" JSONB NOT NULL,
    "timeMs" DOUBLE PRECISION,
    "memoryKb" INTEGER,
    "compilerMessage" TEXT,
    "customOutput" TEXT,

    CONSTRAINT "SubmissionResult_pkey" PRIMARY KEY ("submissionId")
);

-- CreateTable
CREATE TABLE "TestCaseResult" (
    "id" SERIAL NOT NULL,
    "resultId" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "verdict" "Verdict" NOT NULL,
    "timeMs" DOUBLE PRECISION,
    "memoryKb" INTEGER,

    CONSTRAINT "TestCaseResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JudgeJob" (
    "submissionId" INTEGER NOT NULL,
    "state" "Stage" NOT NULL DEFAULT 'WAITING',
    "leaseUntil" TIMESTAMP(3),
    "owner" TEXT,
    "checkpoint" JSONB NOT NULL DEFAULT '{}',
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "JudgeJob_pkey" PRIMARY KEY ("submissionId")
);

-- CreateTable
CREATE TABLE "JudgeUsage" (
    "id" SERIAL NOT NULL,
    "submissionId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "executions" INTEGER NOT NULL,
    "mock" BOOLEAN NOT NULL,

    CONSTRAINT "JudgeUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contest" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "year" TEXT NOT NULL,
    "round" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "duration" INTEGER,
    "freeze" TIMESTAMP(3),
    "format" "Format" NOT NULL,
    "attribution" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "documents" JSONB NOT NULL,
    "results" TEXT NOT NULL,
    "demo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Contest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContestProblem" (
    "contestId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ContestProblem_pkey" PRIMARY KEY ("contestId","problemId")
);

-- CreateTable
CREATE TABLE "ContestParticipant" (
    "userId" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "virtual" BOOLEAN NOT NULL,
    "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContestParticipant_pkey" PRIMARY KEY ("contestId","userId","virtual")
);

-- CreateTable
CREATE TABLE "_ProblemToTag" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProblemToTag_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expires_idx" ON "Session"("expires");

-- CreateIndex
CREATE INDEX "Problem_published_createdAt_idx" ON "Problem"("published", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subtask_problemId_name_key" ON "Subtask"("problemId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Subtask_problemId_position_key" ON "Subtask"("problemId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "TestCase_groupId_name_key" ON "TestCase"("groupId", "name");

-- CreateIndex
CREATE INDEX "Submission_userId_createdAt_idx" ON "Submission"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Submission_contestId_virtual_createdAt_idx" ON "Submission"("contestId", "virtual", "createdAt");

-- CreateIndex
CREATE INDEX "Submission_problemId_verdict_idx" ON "Submission"("problemId", "verdict");

-- CreateIndex
CREATE UNIQUE INDEX "Submission_userId_requestId_key" ON "Submission"("userId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "TestCaseResult_resultId_position_key" ON "TestCaseResult"("resultId", "position");

-- CreateIndex
CREATE INDEX "JudgeJob_state_queuedAt_idx" ON "JudgeJob"("state", "queuedAt");

-- CreateIndex
CREATE INDEX "JudgeUsage_mock_createdAt_idx" ON "JudgeUsage"("mock", "createdAt");

-- CreateIndex
CREATE INDEX "Contest_year_round_idx" ON "Contest"("year", "round");

-- CreateIndex
CREATE INDEX "Contest_start_end_idx" ON "Contest"("start", "end");

-- CreateIndex
CREATE INDEX "ContestProblem_problemId_idx" ON "ContestProblem"("problemId");

-- CreateIndex
CREATE UNIQUE INDEX "ContestProblem_contestId_position_key" ON "ContestProblem"("contestId", "position");

-- CreateIndex
CREATE INDEX "ContestParticipant_userId_idx" ON "ContestParticipant"("userId");

-- CreateIndex
CREATE INDEX "_ProblemToTag_B_index" ON "_ProblemToTag"("B");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemStatement" ADD CONSTRAINT "ProblemStatement_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProblemSource" ADD CONSTRAINT "ProblemSource_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Editorial" ADD CONSTRAINT "Editorial_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subtask" ADD CONSTRAINT "Subtask_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubtaskDependency" ADD CONSTRAINT "SubtaskDependency_childId_fkey" FOREIGN KEY ("childId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubtaskDependency" ADD CONSTRAINT "SubtaskDependency_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestCase" ADD CONSTRAINT "TestCase_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Subtask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubmissionResult" ADD CONSTRAINT "SubmissionResult_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TestCaseResult" ADD CONSTRAINT "TestCaseResult_resultId_fkey" FOREIGN KEY ("resultId") REFERENCES "SubmissionResult"("submissionId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JudgeJob" ADD CONSTRAINT "JudgeJob_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestProblem" ADD CONSTRAINT "ContestProblem_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestProblem" ADD CONSTRAINT "ContestProblem_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "Problem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestParticipant" ADD CONSTRAINT "ContestParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContestParticipant" ADD CONSTRAINT "ContestParticipant_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProblemToTag" ADD CONSTRAINT "_ProblemToTag_A_fkey" FOREIGN KEY ("A") REFERENCES "Problem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProblemToTag" ADD CONSTRAINT "_ProblemToTag_B_fkey" FOREIGN KEY ("B") REFERENCES "Tag"("name") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Contest" ADD CHECK ("end" > "start" AND ("duration" IS NULL OR "duration" > 0) AND ("freeze" IS NULL OR "freeze" BETWEEN "start" AND "end"));
ALTER TABLE "Problem" ADD CHECK ("timeMs" > 0 AND "memoryMb" > 0 AND "maxScore" > 0);
ALTER TABLE "Subtask" ADD CHECK ("points" > 0);
ALTER TABLE "SubtaskDependency" ADD CHECK ("childId" <> "parentId");
ALTER TABLE "JudgeUsage" ADD CHECK ("executions" > 0);
ALTER TABLE "JudgeUsage" ADD FOREIGN KEY ("submissionId") REFERENCES "Submission"("id");
