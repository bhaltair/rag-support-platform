declare module "@prisma/client" {
  export class PrismaClient {
    [key: string]: any;
    $connect(): Promise<void>;
    $disconnect(): Promise<void>;
    $queryRaw<T = unknown>(query: unknown, ...values: unknown[]): Promise<T>;
    $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  }

  export namespace Prisma {
    type Sql = unknown;
    type InputJsonValue = unknown;
    function sql(strings: TemplateStringsArray, ...values: unknown[]): Sql;
    function join(values: unknown[], separator?: string): Sql;
    const empty: Sql;
  }
}
