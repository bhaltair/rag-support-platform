/// <reference types="jest" />

import { type IndexQueue } from "../queue/index-queue";
import { DocumentsService } from "./documents.service";

describe("DocumentsService", () => {
  it("creates a queued document and enqueues indexing", async () => {
    const createdDocument = {
      id: "doc_1",
      workspaceId: "ws_seed",
      title: "Pricing",
      type: "markdown",
      content: "# Pricing\n\nPro includes 10 members.",
      tags: ["pricing"],
      version: "2026.05",
      status: "queued",
      createdAt: new Date("2026-05-13T00:00:00.000Z"),
      updatedAt: new Date("2026-05-13T00:00:00.000Z")
    };
    const prisma = {
      document: {
        create: jest.fn().mockResolvedValue(createdDocument),
        findMany: jest.fn()
      }
    };
    const queue: IndexQueue = {
      add: jest.fn().mockResolvedValue({ id: "job_1" })
    };
    const service = new DocumentsService(prisma as never, queue);

    const document = await service.createDocument({
      workspaceId: "ws_seed",
      title: "Pricing",
      type: "markdown",
      content: "# Pricing\n\nPro includes 10 members.",
      tags: ["pricing"],
      version: "2026.05"
    });

    expect(document.status).toBe("queued");
    expect(prisma.document.create).toHaveBeenCalledWith({
      data: {
        workspaceId: "ws_seed",
        title: "Pricing",
        type: "markdown",
        content: "# Pricing\n\nPro includes 10 members.",
        tags: ["pricing"],
        version: "2026.05",
        status: "queued"
      }
    });
    expect(queue.add).toHaveBeenCalledWith("index-document", { documentId: document.id });
  });
});
