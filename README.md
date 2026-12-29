# AskPilot

L'utilisateur crée un compte, décrit le document qu'il veut, joint s'il le souhaite un modèle et des fichiers de données, puis choisit un ou plusieurs formats. L'IA rédige en arrière-plan, avec les modèles gratuits d'OpenRouter par défaut.

- `backend/` : API NestJS 12, TypeORM, MySQL
- `frontend/` : React 19, Vite, Motion

## Démarrer

Il faut Node.js 22.12 ou plus et MySQL 8 ou plus.

1. Installer les dépendances :
   ```
   npm install
   npm run setup
   ```
2. Copier `backend/.env.example` vers `backend/.env`, puis renseigner `JWT_SECRET`, l'accès MySQL et `OPENROUTER_API_KEY` (clé à créer sur https://openrouter.ai/settings/keys).
3. Créer la base, puis lancer l'application :
   ```
   npm run db:create
   npm run dev
   ```
4. Ouvrir http://localhost:5173

`npm test` lance les tests de bout en bout. Ils utilisent des bases temporaires et de fausses API d'IA, donc aucun crédit.

## Fonctionnement

1. `POST /api/documents` enregistre la demande (`pending`) et répond aussitôt.
2. `GenerationWorker` prend les demandes en attente dans la table `document_requests`.
3. `AiService` transmet la demande au fournisseur choisi par `AI_PROVIDER` (voir plus bas), qui rend les fichiers.
4. L'interface interroge l'API toutes les 2,5 s jusqu'à la fin.

| Route | Rôle |
| --- | --- |
| `POST /api/auth/register`, `/login`, `/logout` | Compte et session (cookie httpOnly). Connexion avec `identifier` : e-mail ou téléphone, avec ou sans indicatif |
| `GET /api/auth/me` | Utilisateur connecté |
| `PATCH /api/auth/me` | Modifier son profil : `lastName`, `firstName`, `phone`, `email` |
| `POST /api/documents` | Nouvelle demande : `title`, `instructions`, `formats`, `template`, `sources` |
| `GET /api/documents`, `/:id` | Liste, détail |
| `POST /api/documents/:id/retry` | Relancer un échec |
| `POST /api/documents/:id/messages` | Demander une amélioration à l'IA : `content`, `addedFormats` pour ajouter des types, `sources` pour joindre des fichiers (formulaire) |
| `DELETE /api/documents/:id` | Supprimer la demande et ses fichiers |
| `GET /api/files/:id` | Télécharger un fichier |

## Choix de l'IA

`AI_PROVIDER=openrouter` (par défaut) : le serveur extrait le texte des fichiers et l'envoie à un modèle gratuit, qui répond par du contenu en JSON. Le serveur fabrique ensuite les fichiers (`backend/src/ai/files/`). Un modèle Word, Excel ou PowerPoint est modifié sur place, donc sa mise en page est conservée.

- `OPENROUTER_MODELS` : modèles essayés dans l'ordre. On passe au suivant après `AI_SWITCH_AFTER_SECONDS` sans réponse, au bout de `AI_MODEL_MAX_SECONDS` (300) au total, ou si le modèle est saturé, en panne ou répond mal.
- Le journal du serveur indique quel modèle a répondu et lesquels ont été écartés.
- Limites d'OpenRouter pour les modèles gratuits : 20 requêtes par minute et 50 par jour, ou 1000 par jour après 10 crédits achetés. Chaque modèle essayé peut compter pour une requête.
- `OPENROUTER_PRIVATE=true` : écarte les fournisseurs qui conservent les textes ou s'en servent pour l'entraînement.

`AI_PROVIDER=claude` : Claude (payant, `ANTHROPIC_API_KEY`) fabrique lui-même les fichiers dans un bac à sable avec les Agent Skills.

## Avant la mise en ligne

- `DB_SYNCHRONIZE=false`, avec des migrations TypeORM à la place
- `COOKIE_SECURE=true` et HTTPS
- Un utilisateur MySQL dédié avec un mot de passe
- Le frontend et `/api` servis sur le même domaine
- Un plafond de dépense dans la console Anthropic

## Crédits

Photo de la page de connexion : [Unsplash](https://images.unsplash.com/photo-1450101499163-c8848c66ca85), licence Unsplash (usage commercial gratuit).
