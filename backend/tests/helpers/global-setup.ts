import { runMigrations } from '../../src/db/migrate.js';
import { toTestDatabase } from './env.js';

export default () => runMigrations(toTestDatabase('MIGRATION_DATABASE_URL'));
