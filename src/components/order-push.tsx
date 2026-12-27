'use client';

import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { currentDevice, updateDevice } from '@/lib/order-alerts/device';

export function OrderPush() {
  const [key, setKey] = useState('');
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window)) {
      setMessage('On iPhone, use Safari → Share → Add to Home Screen. Open Rehanza from that icon.');
      return;
    }
    currentDevice()
      .then((device) => updateDevice('status', device))
      .then((result) => {
        setActive(!!result.active && Notification.permission === 'granted');
        setKey(result.publicKey || '');
        if (!result.publicKey) setMessage('Waiting for server push configuration.');
        else if (Notification.permission === 'denied')
          setMessage('Allow notifications in your device settings first.');
      })
      .catch(() => setMessage('Unable to check this device. Reload to retry.'))
      .finally(() => setBusy(false));
  }, []);

  async function change(action: 'enable' | 'disable' | 'test') {
    setBusy(true);
    setMessage('');
    try {
      if (action === 'enable') {
        if ((await Notification.requestPermission()) !== 'granted') {
          setMessage('Allow notifications in device settings to enable alerts.');
          return;
        }
        await navigator.serviceWorker.register('/order-sw.js');
        const registration = await navigator.serviceWorker.ready;
        const device = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await updateDevice('enable', device);
        setActive(true);
        setMessage('Order and payout alerts enabled on this device.');
      } else {
        const device = await currentDevice();
        if (!device) {
          setActive(false);
          setMessage('Please enable notifications again.');
          return;
        }
        await updateDevice(action, device);
        if (action === 'disable') {
          setActive(false);
          await device.unsubscribe();
          setMessage('Order and payout alerts off on this device.');
        } else setMessage('Test sent. Check your notifications.');
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not update this device.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-3xl border bg-card p-5 space-y-3">
      <div className="flex items-center gap-3">
        <BellRing className="text-primary shrink-0" size={20} />
        <div className="flex-1">
          <h3 className="font-bold">Order &amp; payout notifications</h3>
          <p className="text-sm text-muted-foreground">
            Marketplace orders, Rehanza.in orders and new payouts on this device. Product and amount may
            appear on the lock screen.
          </p>
        </div>
        <Switch
          aria-label="Order &amp; payout notifications"
          checked={active}
          disabled={busy || (!key && !active)}
          onCheckedChange={(on) => change(on ? 'enable' : 'disable')}
        />
      </div>
      {active && (
        <Button variant="outline" type="button" disabled={busy} onClick={() => change('test')}>
          Send test notification
        </Button>
      )}
      <p role="status" className="text-sm font-semibold">
        {message}
      </p>
    </section>
  );
}
