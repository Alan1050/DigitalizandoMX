import { apiRequest } from '../api/client';

export async function recordRegistrationConsents(): Promise<void> {
  await apiRequest('/api/account/consents', {
    method: 'POST',
    body: JSON.stringify({ acceptTerms: true, acceptPrivacy: true }),
  });
}
