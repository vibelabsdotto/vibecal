import { Controller } from '@nestjs/common';
import { TokensService } from './tokens.service';

@Controller('v1/tokens')
export class TokensController {
  constructor(private readonly service: TokensService) {}
}
