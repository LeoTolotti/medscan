import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Optional so `prisma generate` (run on install) works before .env exists;
    // migrate commands still need DATABASE_URL
    url: process.env.DATABASE_URL ?? '',
  },
});
