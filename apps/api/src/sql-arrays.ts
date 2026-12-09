import { type SQL, sql } from 'drizzle-orm';

/** A `uuid[]` of the values, each its own parameter. */
export const uuidArray = (values: readonly string[]): SQL =>
  values.length === 0
    ? sql`'{}'::uuid[]`
    : sql`ARRAY[${sql.join(
        values.map((value) => sql`${value}::uuid`),
        sql`, `,
      )}]`;
