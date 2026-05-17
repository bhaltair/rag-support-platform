import { Body, Controller, Get, Post } from "@nestjs/common";
import { type CreateTicketInput, TicketsService } from "./tickets.service";

@Controller("tickets")
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  create(@Body() body: CreateTicketInput) {
    return this.ticketsService.createTicket(body);
  }

  @Get()
  list() {
    return this.ticketsService.listTickets();
  }
}
