-- AlterTable
ALTER TABLE "UserPermission" ADD COLUMN "sourceRoleId" TEXT;

-- CreateIndex
CREATE INDEX "UserPermission_sourceRoleId_idx" ON "UserPermission"("sourceRoleId");

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_sourceRoleId_fkey" FOREIGN KEY ("sourceRoleId") REFERENCES "Role"("id") ON DELETE SET NULL ON UPDATE CASCADE;
