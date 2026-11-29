import { AppConfig, loadConfig } from '../src/config/app-config';
import { DatabaseService } from '../src/database/database.service';

const config: AppConfig = loadConfig();
const database = new DatabaseService(config);
database.onModuleDestroy();
console.log(
  JSON.stringify({ event: 'database_migrated', path: config.databasePath }),
);
