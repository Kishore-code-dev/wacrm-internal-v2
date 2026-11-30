import { createClient } from '@/lib/supabase/server';
import { loadInitialContactsData } from '@/lib/contacts/load-contacts';
import { ContactsClient } from '@/components/contacts/contacts-client';

export const dynamic = 'force-dynamic';

export default async function ContactsPage() {
  const supabase = await createClient();
  const initialData = await loadInitialContactsData(supabase);

  return <ContactsClient initialData={initialData} />;
}
