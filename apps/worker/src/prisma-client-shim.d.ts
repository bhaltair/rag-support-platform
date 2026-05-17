declare module "@prisma/client" {
  export class PrismaClient {
    [key: string]: any;
    document: {
      update(input: {
        where: { id: string };
        data: { status: "indexing" | "indexed" | "failed" };
      }): Promise<{ id: string; content: string }>;
    };
    documentChunk: {
      deleteMany(input: { where: { documentId: string } }): Promise<unknown>;
      create(input: {
        data: {
          documentId: string;
          section: string;
          text: string;
          tokenEstimate: number;
        };
      }): Promise<{ id: string }>;
    };
    $disconnect(): Promise<void>;
    $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  }
}
