import { redirect } from 'next/navigation';

// Sales Channels ka ek hi page hai: /marketplace. Purana /website duplicate tha.
export default function WebsitePage() {
  redirect('/marketplace');
}
