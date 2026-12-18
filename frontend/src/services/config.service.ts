import { appConfigSchema } from '@wayfinder/shared';
import { apiClient } from './api-client';

export const getAppConfig = () => apiClient.get('/config', appConfigSchema);
