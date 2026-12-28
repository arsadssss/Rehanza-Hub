# REHANZA iPhone Widgets (Scriptable)

Do home screen widgets hain, dono CRM ka asal data dikhate hain:

1. **Rehanza-Orders-Widget.js** — aaj ke orders, sales, platform-wise count
   (Amazon, Flipkart, Meesho, Myntra, Website) aur pending dispatch.
2. **Rehanza-Notifications-Widget.js** — naye orders, payout, cancel/RTO,
   pending dispatch aur low stock alerts.

## Setup (ek baar)

### 1. Token dalna

- Dono script me se koi ek pehle Scriptable app ke andar run karo.
- Screen par token mangega (secure field, token dikhega nahi) — CRM widget
  token paste karke **Save Token** dabao.
- Token sirf iPhone ke Keychain me save hota hai, script file me nahi.
- Dusri script ko token dobara nahi mangna chahiye, dono ek hi token use karti hain.
- Platform logo high-resolution PNG hain, widget me apne aap load + cache honge.

### Token badalna / reset karna

- Scriptable app me koi bhi widget script run karo — menu aayega:
  **Preview Widget / Update Token / Reset Token**.
- **Update Token** — naya token paste karo, purana replace ho jayega.
- **Reset Token** — purana token Keychain se hat jayega, fir naya mangega.
- Token galat/expire ho jaye to widget par **"Token invalid"** dikhega aur
  purana token apne aap saaf ho jayega — Scriptable me script chalakar
  naya token dal do.

### 2. Scriptable me script lana

1. iPhone par Scriptable app kholo.
2. Upar right me **+** dabao, nayi script banao.
3. Naam rakho: `Rehanza-Orders-Widget`
4. Script ka poora code paste karke save karo.
5. Wahi steps dusri script ke liye: `Rehanza-Notifications-Widget`

### 3. Home screen par widget lagana

1. Home screen par khali jagah long-press karo, **+** dabao.
2. **Scriptable** search karke select karo.
3. **Large** size chuno (medium bhi chalega, large best dikhega) aur **Add Widget** dabao.
4. Widget par long-press karke **Edit Widget** kholo.
5. **Script** me `Rehanza-Orders-Widget` select karo.
6. Dusra widget lagakar usme `Rehanza-Notifications-Widget` select karo.

Widget par tap karne se CRM khulega.

## Refresh

- Widget lagbhag har 15 minute me khud refresh mangta hai, lekin asal
  timing iOS decide karta hai — kabhi thoda late ho sakta hai.
- Turant refresh chahiye to Scriptable app me script run karke preview dekho,
  ya widget ko home screen se hata kar dobara lagao.
- Neeche **Synced** time dikhta hai, wahi asal last data time hai.

## Troubleshooting

- **"Setup pending" dikh raha hai** — Scriptable app me script run karke
  token dalo. Widget ke andar token nahi dala ja sakta.
- **"Offline · stale" dikh raha hai** — internet nahi mila ya CRM band hai.
  Purana data dikh raha hai, naya nahi. Internet aate hi khud theek hoga.
- **"Data nahi mila"** — pehli baar data hi nahi aaya. Internet check karo,
  token sahi dala hai ya nahi dekho.
- **Website par "–" dikh raha hai** — rehanza.in se data nahi mila us time.
  Marketplace numbers phir bhi sahi hain.
- **Galat token dal diya / "Token invalid" dikh raha hai** — Scriptable app
  me script run karo, **Update Token** ya **Reset Token** se naya token dalo.
- **"Partial" dikh raha hai (Orders widget)** — website (rehanza.in) ka data
  us time nahi mila, website card par "–" dikhega aur total me website
  shamil nahi hoga. Marketplace numbers sahi hain. Live ki jagah Partial
  isliye dikhta hai taaki galat zero na lage.
- **Logo ki jagah platform ka naam dikh raha hai** — logo load nahi hua,
  naam coloured text me dikhega. Data phir bhi sahi hai.

## Mac Widget (Uebersicht)

**Mac-Rehanza-Widget.jsx** — Mac desktop par wahi neon dashboard: aaj ke
orders, sales, platform-wise count, pending dispatch aur latest
notifications. Data wahi CRM API se aata hai jo iPhone widgets use karte
hain, har 15 minute refresh.

### Setup (ek baar)

1. Mac par [Uebersicht](https://tracesof.net/uebersicht/) install karo
   (free hai).
2. `Mac-Rehanza-Widget.jsx` file ko is folder me rakho:
   `~/Library/Application Support/Übersicht/widgets/`
   (Uebersicht menu bar icon → **Open Widgets Folder** se folder khul jayega.)
3. File kisi text editor me kholo, upar wali line me
   `TOKEN = "PASTE_TOKEN_HERE"` ki jagah apna CRM widget token paste karo
   (wahi token jo iPhone Scriptable me dala tha) aur save karo.
4. Widget desktop par apne aap aa jayega. Token na dala ho to
   **"Token dalo"** message dikhega.

Dhyan do: Mac par token file ke andar rehta hai (iPhone jaisa Keychain
nahi hai), isliye ye file kisi ko bhejna mat. Token badalna ho to file me
naya token paste karke save kar do.

### Troubleshooting

- **"Token invalid"** — file me token galat hai, sahi token dalo.
- **"Offline · stale"** — internet nahi mila ya CRM band hai, purana data
  dikh raha hai. Internet aate hi khud theek hoga.
- **Widget jagah badalni hai** — file ke neeche `className` me `top` /
  `left` ki value badal do.
