import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class TokensService {
  constructor(private readonly database: DatabaseService) {}
}
