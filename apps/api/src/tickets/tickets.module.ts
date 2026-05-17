import { Module } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { TicketsController } from "./tickets.controller";
import { TicketsService } from "./tickets.service";

@Module({
  controllers: [TicketsController],
  providers: [TicketsService, PrismaService],
  exports: [TicketsService]
})
export class TicketsModule {}
