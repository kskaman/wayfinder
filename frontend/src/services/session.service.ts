import { sessionResponseSchema } from '@wayfinder/shared';
import { apiClient } from './api-client';

export const startSession = () => apiClient.post('/sessions', sessionResponseSchema);
