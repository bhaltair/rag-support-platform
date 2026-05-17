export class PrismaClient {
  [key: string]: unknown;

  async $connect(): Promise<void> {}

  async $disconnect(): Promise<void> {}

  async $queryRaw<T = unknown>(): Promise<T> {
    return [] as T;
  }

  async $executeRawUnsafe(): Promise<number> {
    return 0;
  }
}

export const Prisma = {
  sql(strings: TemplateStringsArray, ...values: unknown[]) {
    return { strings, values };
  },
  join(values: unknown[], separator = ",") {
    return { values, separator };
  },
  empty: {}
};
