# Popote

Application familiale mobile-first pour organiser les **plats**, le **planning sur 3 semaines** (du vendredi soir au jeudi) et les **courses (Marché & Placard)** en temps réel, avec présences individuelles, exclusions d'ingrédients et validation via bot Telegram.

- **Site** : export statique Next.js déployé sur GitHub Pages (`https://manechblssr.github.io/popote/`).
- **API & Cron** : Cloudflare Worker (`worker/`) avec Durable Object SQLite (`Family`), WebSockets temps réel, webhook Telegram et Cron Trigger natif.

## Parcours en 3 étapes

1. **Plats** : création rapide (nom + recherche/auto-complétion ou création directe d'ingrédients avec catégorie), mémorisation automatique des quantités de référence par personne (modifiable pour le plat ou par défaut), réutilisation / duplication en un clic depuis les semaines précédentes.
2. **Planning (3 semaines)** : s'étale sur 3 semaines consécutives commençant le **vendredi soir** (vendredi soir → jeudi), avec paramétrage des créneaux, présences individuelles (*« Je mange ici »* + invités), exclusions d'ingrédients par membre (*« Je n'en mange pas »*) et quantités calculées en temps réel.
3. **Courses (Marché & Placard)** : agrégation automatique des plats planifiés + ajouts manuels, bascule en un clic `Courses` ↔ `Placard` (sans supprimer du plat), changement direct de catégorie depuis la liste (*Fruits & Légumes, Viandes & Poissons, Frais, Épicerie, Boulangerie, Surgelés, Autre*).

## Notifications Telegram

- **Validation manuelle** : bouton **« Valider la semaine et envoyer sur Telegram »** en fin de parcours (planning de la semaine validée + convives + liste des courses à acheter hors placard).
- **Cron hebdomadaire automatique** : `[triggers] crons = ["0 14,15 * * FRI"]` dans `worker/wrangler.toml`. Le Worker vérifie l'heure exacte `Europe/Paris` (`vendredi 16h00`, été comme hiver) et envoie **uniquement la semaine à venir qui démarre ce vendredi soir (vendredi soir → jeudi)**.

## Variables d'environnement / Secrets Worker

| Variable | Où | Rôle |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | secret Worker (`wrangler secret put`) | Token donné par @BotFather |
| `TELEGRAM_ADMIN_CHAT_ID` | secret Worker | Identifiant Telegram administrateur (réponse à `/id`) |
| `TELEGRAM_PLAN_CHAT_ID` | secret Worker (facultatif) | Chat ou groupe recevant les récaps (sinon l'administrateur) |
| `CRON_SECRET` | secret Worker (facultatif) | Jeton Bearer pour déclencher manuellement `POST /api/cron/friday` |
| `ALLOWED_ORIGINS` | `worker/wrangler.toml` | Origines autorisées à appeler l'API |
| `API_URL` | variable GitHub Actions | URL du Worker injectée au build GitHub Pages |
