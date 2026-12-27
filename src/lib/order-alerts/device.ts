import { signOut } from 'next-auth/react';

export async function updateDevice(
  action: 'enable' | 'disable' | 'test' | 'status',
  device?: PushSubscription | null,
) {
  const res = await fetch('/api/order-alerts/device', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, device }),
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 403) throw new Error('This CRM user is not enabled for device alerts.');
  if (!res.ok) throw new Error('Could not ' + action + ' order alerts. Please retry.');
  return res.json() as Promise<{ active?: boolean; publicKey?: string }>;
}

export async function currentDevice() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg?.pushManager.getSubscription() ?? null;
}

export async function signOutDevice() {
  try {
    const device = await currentDevice();
    if (device) {
      await Promise.allSettled([device.unsubscribe(), updateDevice('disable', device)]);
    }
  } finally {
    await signOut({ callbackUrl: '/login' });
  }
}
