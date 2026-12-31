-- Additive CEO Supervisor Override fields on LeaveRequest (preserves original supervisor decision)
ALTER TABLE "LeaveRequest"
  ADD COLUMN "ceoOverrideStatus" "FinalApprovalStatus",
  ADD COLUMN "ceoOverrideById" TEXT,
  ADD COLUMN "ceoOverrideAt" TIMESTAMP(3),
  ADD COLUMN "ceoOverrideReason" TEXT;

CREATE INDEX "LeaveRequest_ceoOverrideById_idx" ON "LeaveRequest"("ceoOverrideById");

ALTER TABLE "LeaveRequest"
  ADD CONSTRAINT "LeaveRequest_ceoOverrideById_fkey"
  FOREIGN KEY ("ceoOverrideById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
