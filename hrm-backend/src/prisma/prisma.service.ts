
import "dotenv/config";

import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

const globalForPrisma = globalThis as unknown as {
  __hrmPgPool?: Pool;
};

function getOrCreatePgPool(connectionString: string): Pool {
  if (globalForPrisma.__hrmPgPool) {
    return globalForPrisma.__hrmPgPool;
  }

  const parsedMax = Number(process.env.PG_POOL_MAX ?? 5);
  const max = Number.isFinite(parsedMax) && parsedMax > 0 ? Math.floor(parsedMax) : 5;

  const pool = new Pool({
    connectionString,
    max,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  globalForPrisma.__hrmPgPool = pool;
  return pool;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }

    const pool = getOrCreatePgPool(connectionString);
    const adapter = new PrismaPg(pool);

    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
    console.log("PostgreSQL connected successfully!");
  }

  async onModuleDestroy() {
    if (process.env.VERCEL !== "1") {
      await this.$disconnect();
    }
  }
}
