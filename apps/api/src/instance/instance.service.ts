import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { hasUsers, readSignupOpen, writeSignupOpen } from './instance-settings';

/** `InstanceSettings` shape of contract §7. */
export interface InstanceSettingsDto {
  signupOpen: boolean;
}

/** `GET /v1/public/instance` (contract §7). */
export interface PublicInstanceDto {
  googleSignIn: boolean;
  signupOpen: boolean;
}

@Injectable()
export class InstanceService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: AppConfig,
  ) {}

  getSettings(): InstanceSettingsDto {
    return { signupOpen: readSignupOpen(this.database.db, this.config) };
  }

  updateSettings(input: InstanceSettingsDto): InstanceSettingsDto {
    writeSignupOpen(this.database.db, input.signupOpen);
    return this.getSettings();
  }

  /** What the sign-in and sign-up pages offer. An empty instance is always open. */
  getPublicInfo(): PublicInstanceDto {
    const db = this.database.db;
    return {
      googleSignIn: this.config.googleConfigured,
      signupOpen: !hasUsers(db) || readSignupOpen(db, this.config),
    };
  }
}
