import { Body, Controller, Get, Post } from "@nestjs/common";
import { type CreateDocumentInput, DocumentsService } from "./documents.service";

@Controller("documents")
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  create(@Body() body: CreateDocumentInput) {
    return this.documentsService.createDocument(body);
  }

  @Get()
  list() {
    return this.documentsService.listDocuments();
  }
}
