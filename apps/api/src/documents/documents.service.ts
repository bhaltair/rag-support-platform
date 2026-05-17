import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { INDEX_QUEUE, type IndexQueue } from "../queue/index-queue";

export interface CreateDocumentInput {
  workspaceId: string;
  title: string;
  type: string;
  content: string;
  tags: string[];
  version: string;
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(INDEX_QUEUE) private readonly indexQueue: IndexQueue
  ) {}

  async createDocument(input: CreateDocumentInput) {
    const document = await this.prisma.document.create({
      data: {
        workspaceId: input.workspaceId,
        title: input.title,
        type: input.type,
        content: input.content,
        tags: input.tags,
        version: input.version,
        status: "queued"
      }
    });

    await this.indexQueue.add("index-document", { documentId: document.id });
    return document;
  }

  listDocuments() {
    return this.prisma.document.findMany({
      orderBy: { createdAt: "desc" }
    });
  }
}
