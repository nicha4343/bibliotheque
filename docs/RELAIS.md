# Relais de connexion et clés de l'application (lot 18)

À faire **une seule fois**, par le propriétaire de l'application. Ensuite, personne d'autre ne crée de clé : les utilisateurs touchent « Se connecter à Google Drive » et, s'ils le souhaitent, « Connecter OpenRouter ».

Le projet Google Cloud est celui que le propriétaire a déjà (clé Google Books, client OAuth « Application Web » en production, accès `drive.appdata` et `drive.file`, API Books, Drive et Picker activées ; voir les parties 2 à 4 de l'ancien guide, dans l'historique du dépôt). Rien n'y change : l'adresse de redirection reste `https://nicha4343.github.io/bibliotheque/`.

## 1. Le relais (Cloudflare Workers, gratuit)

1. Créer un compte sur https://dash.cloudflare.com/sign-up (adresse électronique, sans carte bancaire).
2. Dans `relay/wrangler.toml`, renseigner `GOOGLE_CLIENT_ID` (identifiant du client Google, public : il se termine par `.apps.googleusercontent.com`).
3. Dans un terminal, depuis le dossier `relay/` :

   ```
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

   `login` ouvre le navigateur pour autoriser Wrangler sur le compte Cloudflare. `deploy` affiche l'adresse du relais, de la forme `https://bibliotheque-relais.<compte>.workers.dev`. `secret put` demande le code secret du client Google (`GOCSPX-…`) : il est collé dans le terminal, jamais écrit dans un fichier.
4. Changer le code secret plus tard (perte, divulgation) : en créer un nouveau dans la console Google Cloud (« Clients », le client, « Ajouter un code secret »), relancer `npx wrangler secret put GOOGLE_CLIENT_SECRET`, puis désactiver l'ancien chez Google. L'application n'a pas à être republiée.

## 2. Les trois variables du dépôt GitHub

Aucune n'est secrète, mais aucune n'est écrite dans le dépôt : elles sont données à la construction.

```
gh variable set GOOGLE_CLIENT_ID --body "<identifiant du client>.apps.googleusercontent.com"
gh variable set GOOGLE_RELAY_URL --body "https://bibliotheque-relais.<compte>.workers.dev"
gh variable set GOOGLE_BOOKS_KEY --body "AIza…"
```

La clé Google Books doit être limitée à `https://nicha4343.github.io/bibliotheque/*` et à la seule « Books API » : elle sera lisible dans l'application publiée, mais inutilisable ailleurs. Son quota quotidien est commun à tous les utilisateurs (page « Quotas » de la console pour le consulter ou demander davantage).

Puis relancer le déploiement : `gh workflow run deploy.yml` (ou pousser un commit).

## 3. Sur l'ordinateur

Pour essayer avec `npm run dev`, un fichier `.env.local` (ignoré par git) :

```
VITE_GOOGLE_CLIENT_ID=<identifiant du client>.apps.googleusercontent.com
VITE_GOOGLE_RELAY_URL=https://bibliotheque-relais.<compte>.workers.dev
VITE_GOOGLE_BOOKS_KEY=AIza…
```

La clé Google Books limitée à l'adresse publiée ne répond pas depuis `localhost` : y ajouter `http://localhost:5173/*` dans ses restrictions, ou employer une clé personnelle dans les Paramètres.

## Vérifier

- `https://bibliotheque-relais.<compte>.workers.dev/token` ouvert dans un navigateur répond `{"error":"origin_not_allowed"}` : le relais est en ligne et refuse les pages étrangères.
- Dans l'application publiée, « Sauvegarde sur Google Drive » n'affiche plus que « Se connecter à Google Drive » et « Utiliser vos propres identifiants Google ».
- Les téléphones déjà connectés avec un client personnel continuent sans changement ; « Utiliser vos propres identifiants Google », puis « Revenir aux identifiants de l'application », les fait passer au client de l'application.
