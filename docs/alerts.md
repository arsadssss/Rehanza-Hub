# Rehanza mobile alerts

New manual marketplace orders, signed WooCommerce order creation events and newly saved payouts share a dashboard inbox. Payout edits, duplicate saves, historical payout resets and cancelled/RTO marketplace entries do not trigger cards. The animation uses the browser's audio policy and offers a play control if autoplay is blocked. System notification sounds follow phone settings.

## Server setup

1. Use the existing Neon database and the canonical HTTPS NEXTAUTH_URL. Set CRM_ALERT_USER_IDS to a comma-separated list of verified CRM user IDs permitted to see both accounts. The default is deny. The app creates order_alerts and order_devices via the existing database connection on first use. Store no credentials in the repository.
2. Generate one VAPID pair in a secure terminal using the installed web-push CLI (generate-vapid-keys). Keep VAPID_PRIVATE_KEY server-only. Set VAPID_PUBLIC_KEY and VAPID_SUBJECT (a monitored mailto address). Keep the pair stable or subscribe devices again.
3. Create an independent, random WC_ORDER_WEBHOOK_SECRET. After deploying, set up one active Order created webhook in WooCommerce under Settings → Advanced → Webhooks. Set Delivery URL to the canonical CRM origin followed by /api/order-alerts/woocommerce. Use the same secret and WooCommerce REST API v3. Never reuse the read-only commerce key. Only signed order.created JSON events in INR with an eligible status are accepted. The activation ping does not create an event.
4. On iPhone, add the site from Safari to Home Screen and launch from the icon. In Settings → Preferences, turn on Order & payout notifications, allow notifications and send a test. Check the lock screen. Each device is opt-in. Sign-out disables its subscription. Test with an approved order and payout only. No live records are needed for the built-in test.
5. Disable the webhook and device switches before rolling back. Keep keys private and remove unused subscriptions.

## Scope

Only alerts recorded since activation appear. A fresh browser starts with today in India. Returning browsers receive up to 100 events per dashboard check within seven days. Cards are deduplicated per browser and CRM user. A newly saved item is displayed immediately to its creator. Push delivery is best effort. An unavailable push provider never rolls back a sale or payout. Delivery failures are not automatically retried. Expired endpoints are removed. Event keys are retained to prevent webhook replays. Never log raw webhook bodies, push endpoints or secrets.
