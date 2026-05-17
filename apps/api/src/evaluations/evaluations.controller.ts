import { Controller, Get, Post } from "@nestjs/common";
import { EvaluationsService } from "./evaluations.service";

@Controller("evaluations")
export class EvaluationsController {
  constructor(private readonly evaluationsService: EvaluationsService) {}

  @Get()
  latestRun() {
    return this.evaluationsService.getLatestRun();
  }

  @Post()
  runEvaluation() {
    return this.evaluationsService.runEvaluation();
  }

  @Post("run")
  runNamedEvaluation() {
    return this.evaluationsService.runEvaluation();
  }
}
