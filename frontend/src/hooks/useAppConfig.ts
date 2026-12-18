import { useQuery } from '@tanstack/react-query';
import { getAppConfig } from '../services/config.service';

export const useAppConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: getAppConfig, staleTime: Infinity });
