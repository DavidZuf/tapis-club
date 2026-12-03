# Tapis Club

L'app poker des potes : palmarès et Ceinture, minuteur de soirée, qui doit quoi, souvenirs, planning, et une table en ligne où **Gégé**, le croupier bot, distribue.

- `web/` : le site (HTML/CSS/JS, sans build). Hébergé sur Vercel.
- `supabase/migrations/0001_init.sql` : la base (tables, sécurité, code du club, les 7 joueurs).
- `supabase/functions/croupier/` : Gégé. Lui seul connaît le paquet.
- `web/poker.js` = `supabase/functions/_shared/poker.js` : le moteur de poker (identiques, `npm run check` vérifie + simule 300 parties).

## Mise en ligne (une seule fois)

### 1. Base de données
Supabase → **SQL Editor** → New query → colle `supabase/migrations/0001_init.sql` → **Run**, puis pareil avec `0002_multi_appareils.sql`.

### 2. Connexion sans e-mail
Supabase → **Authentication → Sign In / Providers** → active **Allow anonymous sign-ins**.
Personne ne voit de connexion : juste le code du club (`TAPIS` au départ), puis « montre ta carte ». Depuis un nouvel appareil, on retape le code et on retourne sa carte (« C'est bien toi ? »).

### 3. Gégé (le croupier)
- Supabase → avatar en haut à droite → **Account preferences → Access Tokens** → *Generate new token* → copie-le.
- GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret** : nom `SUPABASE_ACCESS_TOKEN`, valeur = le token.
- GitHub → onglet **Actions** → *Déployer Gégé (croupier)* → **Run workflow**.
Ensuite Gégé se redéploie tout seul à chaque modification de `supabase/functions/`.

### 4. Le site
vercel.com → **Add New → Project** → importe `tapis-club` → **Root Directory : `web`** → Framework : *Other* → **Deploy**.

## Admin
L'admin est `david-zuf` (changeable dans la table `club_config`). Dans son profil : changer le code du club, libérer une carte.

## Tester en local
```
npm run check     # moteur de poker
npm run dev       # sert web/ sur http://localhost:3000
```
