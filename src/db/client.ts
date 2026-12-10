import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type DatabaseGlobals = typeof globalThis & {
  __zeitlotsePostgres?: ReturnType<typeof postgres>;
};

const globalForDatabase = globalThis as DatabaseGlobals;

function getPostgresClient(): ReturnType<typeof postgres> {
  if (globalForDatabase.__zeitlotsePostgres) return globalForDatabase.__zeitlotsePostgres;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL ist nicht konfiguriert.");

  const client = postgres(connectionString, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  globalForDatabase.__zeitlotsePostgres = client;
  return client;
}

export function getDatabase() {
  return drizzle(getPostgresClient(), { schema });
}

export async function pingDatabase(): Promise<void> {
  await getDatabase().execute(sql`select 1`);
}
