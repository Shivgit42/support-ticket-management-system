-- CreateTable
CREATE TABLE "EmailNotification" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "sender" VARCHAR(254) NOT NULL,
    "recipient" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(160) NOT NULL,
    "body" TEXT NOT NULL,
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "leaseToken" UUID,
    "sentAt" TIMESTAMPTZ(3),
    "failedAt" TIMESTAMPTZ(3),
    "lastError" VARCHAR(48),
    "providerMessageId" UUID,

    CONSTRAINT "EmailNotification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailNotification_activityId_key" ON "EmailNotification"("activityId");

-- CreateIndex
CREATE INDEX "EmailNotification_delivery_idx" ON "EmailNotification"("sentAt", "failedAt", "availableAt", "id");

-- AddForeignKey
ALTER TABLE "EmailNotification" ADD CONSTRAINT "EmailNotification_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
