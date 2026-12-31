-- CreateTable
CREATE TABLE "StoredBinaryContent" (
    "id" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "encryptionAlg" TEXT NOT NULL DEFAULT 'NONE',
    "encryptionKeyId" TEXT,
    "iv" BYTEA,
    "authTag" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredBinaryContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BinaryContentOwner" (
    "id" TEXT NOT NULL,
    "binaryContentId" TEXT NOT NULL,
    "ownerModule" TEXT NOT NULL,
    "ownerRecordId" TEXT NOT NULL,
    "purpose" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "retiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BinaryContentOwner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BinaryContentOwner_binaryContentId_key" ON "BinaryContentOwner"("binaryContentId");

-- CreateIndex
CREATE INDEX "BinaryContentOwner_ownerModule_ownerRecordId_isActive_idx" ON "BinaryContentOwner"("ownerModule", "ownerRecordId", "isActive");

-- AddForeignKey
ALTER TABLE "BinaryContentOwner" ADD CONSTRAINT "BinaryContentOwner_binaryContentId_fkey" FOREIGN KEY ("binaryContentId") REFERENCES "StoredBinaryContent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
