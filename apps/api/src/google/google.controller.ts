import { Controller } from '@nestjs/common';
import { GoogleService } from './google.service';

@Controller('v1/google')
export class GoogleController {
  constructor(private readonly service: GoogleService) {}
}
