'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Volume2, VolumeX, X, Play } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState, useRef, type CSSProperties } from 'react';
import { amountLabel as price, type ActivityRow } from '@/lib/order-alerts/order';
import { Parcel, Wallet } from './activity-art';
import styles from './activity.module.css';

const logo = (name: string) =>
  ['amazon', 'flipkart', 'meesho', 'myntra'].includes(name.toLowerCase())
    ? '/images/platforms/' + name.toLowerCase() + '.svg'
    : '/images/favicon.png?v=2';

function get(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function put(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function ActivityCards() {
  const { data } = useSession();
  const user = (data?.user as { id?: string } | undefined)?.id;
  return user ? <Inbox key={user} storageKey={'rehanza:alerts:' + user} /> : null;
}

function Inbox({ storageKey }: { storageKey: string }) {
  const path = usePathname();
  const [queue, setQueue] = useState<ActivityRow[][]>([]);
  useEffect(() => {
    let cancelled = false,
      busy = false;
    const recentKey = storageKey + ':seen';
    function remember(rows: ActivityRow[], local = false) {
      if (cancelled || !rows.length) return;
      const cursor = Number(get(storageKey) || 0);
      const recent = (get(recentKey) || '').split(',').filter(Boolean);
      const fresh = rows.filter((r) => Number(r.id) > cursor && !recent.includes(String(r.id)));
      // A local save must not skip earlier, unseen events on another device.
      if (local) put(recentKey, [...recent, ...fresh.map((r) => r.id)].slice(-100).join(','));
      else put(storageKey, String(Math.max(cursor, ...rows.map((r) => Number(r.id)))));
      const groups = [
        fresh.filter((r) => r.details.kind === 'order'),
        fresh.filter((r) => r.details.kind === 'payout'),
      ];
      if (fresh.length) setQueue((q) => q.concat(groups.filter((group) => group.length)));
    }
    const saved = (e: Event) => remember([(e as CustomEvent<ActivityRow>).detail], true);
    async function check() {
      if (path !== '/dashboard' || document.hidden || busy) return;
      busy = true;
      try {
        const res = await fetch('/api/order-alerts?after=' + (get(storageKey) || ''), {
          cache: 'no-store',
        });
        if (res.ok) {
          const rows = await res.json();
          if (!document.hidden && Array.isArray(rows)) remember(rows);
        }
      } catch {
        /* Retry when the dashboard is next visible. */
      } finally {
        busy = false;
      }
    }
    const message = (e: MessageEvent) => {
      if (e.data === 'refresh-order-alerts') void check();
    };
    window.addEventListener('crm-activity', saved);
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    navigator.serviceWorker?.addEventListener('message', message);
    void check();
    return () => {
      cancelled = true;
      window.removeEventListener('crm-activity', saved);
      window.removeEventListener('pageshow', check);
      document.removeEventListener('visibilitychange', check);
      navigator.serviceWorker?.removeEventListener('message', message);
    };
  }, [path, storageKey]);
  const group = queue[0];
  return group ? (
    <Card
      key={group[0].id}
      rows={group}
      soundKey={storageKey + ':mute'}
      close={() => setQueue((q) => q.slice(1))}
    />
  ) : null;
}

function Card({ rows, soundKey, close }: { rows: ActivityRow[]; soundKey: string; close: () => void }) {
  const payout = rows[0].details.kind === 'payout';
  const total = rows.reduce((n, r) => n + r.details.amount, 0);
  const [value, setValue] = useState(0);
  const [muted, setMuted] = useState(() => get(soundKey) === '1');
  const [blocked, setBlocked] = useState(false);
  const [paused, setPaused] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const latestClose = useRef(close);
  latestClose.current = close;
  const play = () =>
    audio.current
      ?.play()
      .then(() => setBlocked(false))
      .catch(() => setBlocked(true));
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    const start = performance.now() + 550;
    function count(now: number) {
      const t = Math.max(0, Math.min(1, (now - start) / 1050));
      setValue(t === 1 ? total : Math.round(total * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(count);
    }
    if (reduced) setValue(total);
    else frame = requestAnimationFrame(count);
    const sound = setTimeout(() => {
      if (get(soundKey) !== '1') play();
    }, 400);
    return () => {
      clearTimeout(sound);
      cancelAnimationFrame(frame);
    };
  }, [soundKey, total]);
  useEffect(() => {
    if (paused || rows.length > 3 || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    const timeout = setTimeout(() => latestClose.current(), 6500);
    return () => clearTimeout(timeout);
  }, [paused, rows.length]);

  const destination = payout
    ? '/finance?tab=payouts'
    : rows.some((r) => r.details.platform !== 'Rehanza.in')
      ? '/marketplace?tab=orders'
      : '/marketplace';
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <div className={styles.stage}>
          <Dialog.Content
            className={styles.sheet + ' ' + (payout ? styles.money : '')}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (e.target as HTMLElement).focus();
            }}
            onKeyDown={() => setPaused(true)}
            onPointerDown={() => setPaused(true)}
            onScroll={() => setPaused(true)}
          >
            <audio ref={audio} preload="auto" src="/order-received.mp3" />
            <button
              className={styles.control + ' left-4'}
              aria-label={blocked ? 'Play sound' : muted ? 'Unmute' : 'Mute'}
              onClick={() => {
                const next = blocked ? false : !muted;
                put(soundKey, next ? '1' : '0');
                setMuted(next);
                if (next) audio.current?.pause();
                else play();
              }}
            >
              {blocked ? <Play size={17} /> : muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <Dialog.Close aria-label="Close" className={styles.control + ' right-4'}>
              <X size={19} />
            </Dialog.Close>
            {payout ? <Wallet /> : <Parcel />}
            <Dialog.Title className={styles.title + ' font-headline'}>
              {payout ? (
                rows.length === 1 ? (
                  'New payout added!'
                ) : (
                  rows.length + ' new payouts!'
                )
              ) : (
                <>
                  <b>{rows.length}</b> new order{rows.length === 1 ? '' : 's'}!
                </>
              )}
            </Dialog.Title>
            <Dialog.Description className={styles.sub}>
              <span aria-hidden>{price(value)}</span>
              <span className="sr-only">{price(total)}</span>
              {payout ? (rows.length === 1 ? ' payout' : ' in payouts') : ' in order value'}
            </Dialog.Description>
            {rows.map(({ id, details: r }, i) => (
              <div
                key={id}
                className={styles.row}
                style={{ animationDelay: 0.7 + Math.min(i, 3) * 0.2 + 's' }}
              >
                <img width="40" height="40" src={logo(r.platform)} alt="" />
                <span>
                  {r.kind === 'order' ? r.product : r.platform}
                  <small>
                    {r.kind === 'order'
                      ? r.platform + ' · Qty ' + r.qty
                      : new Date(r.date + 'T00:00:00').toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                  </small>
                </span>
                <strong className="font-headline">{price(r.amount)}</strong>
              </div>
            ))}
            <Link className={styles.open} href={destination} onClick={close}>
              View {payout ? 'payouts' : 'orders'} <ArrowRight size={18} />
              {!paused && rows.length <= 3 && <span className={styles.bar} />}
            </Link>
          </Dialog.Content>
          {Array.from({ length: 58 }, (_, i) => (
            <i
              key={i}
              className={styles.confetti}
              style={
                {
                  '--x': (i % 2 ? 1 : -1) * (25 + ((i * 17) % 24)) + 'vw',
                  '--y': -(15 + ((i * 23) % 33)) + 'vh',
                  animationDelay: 0.34 + (i % 11) * 0.025 + 's',
                  background: ['#ffc12d', payout ? '#16ae86' : '#ff6520', '#00c693', '#fff1c9'][i % 4],
                } as CSSProperties
              }
            />
          ))}
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
