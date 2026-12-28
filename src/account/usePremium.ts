import { useQuery } from '@tanstack/react-query';

import { useSession } from '../auth/AuthProvider.tsx';
import { supabase } from '../lib/supabase.ts';

/** Whether the person has the Premium plan. It only decides what is offered: what the server gives, the server checks. */
export function usePremium() {
  const { userId } = useSession();
  return useQuery({ queryKey: ['premium'], queryFn: async () => (await supabase.rpc('has_premium', { p_user: userId ?? '' }).throwOnError()).data });
}
