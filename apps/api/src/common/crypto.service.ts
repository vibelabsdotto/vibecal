import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { decrypt, encrypt } from './crypto';

/** AES-256-GCM bound to ENCRYPTION_KEY; use for Google tokens at rest. */
@Injectable()
export class CryptoService {
  constructor(private readonly config: AppConfig) {}

  encrypt(plaintext: string): string {
    return encrypt(plaintext, this.config.encryptionKey);
  }

  decrypt(payload: string): string {
    return decrypt(payload, this.config.encryptionKey);
  }
}
