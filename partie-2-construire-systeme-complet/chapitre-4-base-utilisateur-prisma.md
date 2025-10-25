# Chapitre 4 : Créer une base utilisateur avec Prisma

## 📋 Dans ce chapitre

- Introduction à Prisma ORM
- Configuration et installation
- Modélisation du schéma utilisateur
- Génération du client Prisma
- Migrations et gestion des données
- Bonnes pratiques Prisma

---

## 4.1 Pourquoi Prisma ?

### 4.1.1 Qu'est-ce que Prisma ?

**Prisma** est un ORM (Object-Relational Mapping) moderne pour Node.js et TypeScript. Il remplace avantageusement les ORMs traditionnels comme Sequelize ou TypeORM.

**Les 3 composants de Prisma :**

```
┌─────────────────────────────────────────┐
│         Prisma Studio                   │
│    (Interface visuelle pour la DB)      │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│         Prisma Client                   │
│   (Client auto-généré et type-safe)     │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│         Prisma Migrate                  │
│     (Gestion des migrations)            │
└─────────────────────────────────────────┘
```

### 4.1.2 Avantages de Prisma

**✅ Type safety complet**

```typescript
// Prisma génère les types TypeScript automatiquement
const user = await prisma.user.findUnique({
    where: { email: "test@example.com" }
});

// TypeScript connaît exactement la structure de 'user'
console.log(user.email);  // ✅ Type-safe
console.log(user.invalid); // ❌ Erreur TypeScript
```

**✅ Auto-complétion intelligente**

```typescript
const users = await prisma.user.findMany({
    where: {
        email: { contains: "gmail" },
        // ↑ Auto-complétion propose : contains, startsWith, endsWith, etc.
    },
    select: {
        // ↑ Auto-complétion propose tous les champs disponibles
        id: true,
        email: true,
        name: true
    }
});
```

**✅ Relations simplifiées**

```typescript
// Récupérer un utilisateur avec ses posts
const user = await prisma.user.findUnique({
    where: { id: "123" },
    include: {
        posts: true,  // Inclut automatiquement les posts
        profile: true
    }
});
```

**✅ Migrations gérées**

```bash
# Créer une migration
npx prisma migrate dev --name add-user-table

# Appliquer en production
npx prisma migrate deploy
```

### 4.1.3 Comparaison avec d'autres solutions

| Critère | Prisma | TypeORM | Sequelize | Raw SQL |
|---------|--------|---------|-----------|---------|
| **Type Safety** | 🟢 Excellent | 🟡 Bon | 🔴 Faible | 🔴 Aucun |
| **Auto-complétion** | 🟢 Excellent | 🟡 Moyen | 🔴 Faible | 🔴 Aucun |
| **Courbe d'apprentissage** | 🟢 Facile | 🟡 Moyenne | 🟡 Moyenne | 🟡 Moyenne |
| **Performance** | 🟢 Bon | 🟡 Moyen | 🟡 Moyen | 🟢 Excellent |
| **Migrations** | 🟢 Intégré | 🟢 Intégré | 🟡 Manuel | 🔴 Manuel |
| **Écosystème** | 🟢 Moderne | 🟡 Mature | 🟡 Mature | N/A |

---

## 4.2 Installation et configuration

### 4.2.1 Initialiser un projet Node.js avec TypeScript

```bash
# Créer le projet
mkdir auth-system
cd auth-system
npm init -y

# Installer TypeScript et dépendances
npm install -D typescript @types/node ts-node nodemon
npm install express
npm install -D @types/express

# Initialiser TypeScript
npx tsc --init
```

### 4.2.2 Installer Prisma

```bash
# Installer Prisma CLI en dev
npm install -D prisma

# Installer le client Prisma
npm install @prisma/client

# Initialiser Prisma
npx prisma init
```

**Résultat :**

```
auth-system/
├── prisma/
│   └── schema.prisma      # Schéma de la base de données
├── .env                   # Variables d'environnement (DATABASE_URL)
├── node_modules/
└── package.json
```

### 4.2.3 Configurer la base de données

**Option 1 : PostgreSQL (recommandé pour production)**

```env
# .env
DATABASE_URL="postgresql://user:password@localhost:5432/auth_db?schema=public"
```

**Option 2 : SQLite (idéal pour développement)**

```env
# .env
DATABASE_URL="file:./dev.db"
```

```prisma
// schema.prisma
datasource db {
  provider = "sqlite"  // Changer de postgresql à sqlite
  url      = env("DATABASE_URL")
}
```

**Option 3 : MySQL**

```env
# .env
DATABASE_URL="mysql://user:password@localhost:3306/auth_db"
```

### 4.2.4 Configuration initiale du schema.prisma

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// Les modèles seront définis ici
```

---

## 4.3 Modélisation du schéma utilisateur

### 4.3.1 Modèle utilisateur de base

```prisma
model User {
  id           String   @id @default(uuid())
  email        String   @unique
  name         String
  passwordHash String   @map("password_hash")
  role         Role     @default(USER)
  isActive     Boolean  @default(true) @map("is_active")
  
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")

  @@map("users")
}

enum Role {
  USER
  ADMIN
  SUPER_ADMIN
}
```

**Explications :**

- `@id` : Clé primaire
- `@default(uuid())` : Génère automatiquement un UUID
- `@unique` : Contrainte d'unicité sur l'email
- `@map("password_hash")` : Nom de la colonne en base (snake_case)
- `@@map("users")` : Nom de la table en base
- `@updatedAt` : Mis à jour automatiquement par Prisma

### 4.3.2 Modèle enrichi avec relations

```prisma
// prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ===== MODÈLE USER =====
model User {
  id           String   @id @default(uuid())
  
  // Identifiants
  email        String   @unique
  username     String?  @unique
  passwordHash String   @map("password_hash")
  
  // Profil
  name         String
  avatar       String?
  bio          String?
  
  // Sécurité
  isEmailVerified    Boolean   @default(false) @map("is_email_verified")
  emailVerifiedAt    DateTime? @map("email_verified_at")
  passwordChangedAt  DateTime? @map("password_changed_at")
  
  // 2FA
  twoFactorEnabled   Boolean   @default(false) @map("two_factor_enabled")
  twoFactorSecret    String?   @map("two_factor_secret")
  backupCodes        String[]  @default([]) @map("backup_codes")
  
  // Rôles et permissions
  role         Role      @default(USER)
  permissions  String[]  @default([])
  isActive     Boolean   @default(true) @map("is_active")
  isBanned     Boolean   @default(false) @map("is_banned")
  bannedAt     DateTime? @map("banned_at")
  banReason    String?   @map("ban_reason")
  
  // Tracking
  lastLoginAt  DateTime? @map("last_login_at")
  lastLoginIp  String?   @map("last_login_ip")
  loginCount   Int       @default(0) @map("login_count")
  
  // Sécurité avancée
  failedLoginAttempts Int       @default(0) @map("failed_login_attempts")
  lockedUntil         DateTime? @map("locked_until")
  
  // Dates système
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")
  deletedAt    DateTime? @map("deleted_at")
  
  // Relations
  refreshTokens     RefreshToken[]
  passwordResetTokens PasswordResetToken[]
  emailVerificationTokens EmailVerificationToken[]
  sessions          Session[]
  loginLogs         LoginLog[]

  @@index([email])
  @@index([username])
  @@index([createdAt])
  @@map("users")
}

// ===== MODÈLE REFRESH TOKEN =====
model RefreshToken {
  id        String   @id @default(uuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  revokedAt DateTime? @map("revoked_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
  @@map("refresh_tokens")
}

// ===== MODÈLE PASSWORD RESET TOKEN =====
model PasswordResetToken {
  id        String   @id @default(uuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  usedAt    DateTime? @map("used_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([token])
  @@map("password_reset_tokens")
}

// ===== MODÈLE EMAIL VERIFICATION TOKEN =====
model EmailVerificationToken {
  id        String   @id @default(uuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  verifiedAt DateTime? @map("verified_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("email_verification_tokens")
}

// ===== MODÈLE SESSION (optionnel pour session-based auth) =====
model Session {
  id        String   @id @default(uuid())
  sessionId String   @unique @map("session_id")
  userId    String   @map("user_id")
  data      Json
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
  @@map("sessions")
}

// ===== MODÈLE LOGIN LOG =====
model LoginLog {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  ipAddress String   @map("ip_address")
  userAgent String   @map("user_agent")
  success   Boolean
  failureReason String? @map("failure_reason")
  timestamp DateTime @default(now())
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([timestamp])
  @@index([ipAddress])
  @@map("login_logs")
}

// ===== ENUMS =====
enum Role {
  USER
  MODERATOR
  ADMIN
  SUPER_ADMIN
}
```

### 4.3.3 Comprendre les relations Prisma

**Relation 1-N (One-to-Many)**

```prisma
model User {
  id            String         @id @default(uuid())
  refreshTokens RefreshToken[]  // Un user a plusieurs refresh tokens
}

model RefreshToken {
  id     String @id @default(uuid())
  userId String @map("user_id")
  
  // Relation inverse : un token appartient à un user
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
}
```

**Options de cascade :**

- `Cascade` : Si l'user est supprimé, supprimer aussi ses tokens
- `SetNull` : Si l'user est supprimé, mettre userId à NULL
- `Restrict` : Empêcher la suppression si des tokens existent
- `NoAction` : Ne rien faire (comportement par défaut)

**Relation 1-1 (One-to-One)**

```prisma
model User {
  id      String   @id @default(uuid())
  profile Profile?  // Un user a un seul profil (optionnel)
}

model Profile {
  id     String @id @default(uuid())
  userId String @unique @map("user_id")  // @unique = relation 1-1
  bio    String
  
  user   User   @relation(fields: [userId], references: [id])
}
```

---

## 4.4 Générer le client Prisma

### 4.4.1 Première génération

```bash
# Générer le client Prisma
npx prisma generate
```

**Résultat :**

```
✔ Generated Prisma Client (5.7.0) to ./node_modules/@prisma/client
```

Le client est maintenant disponible :

```typescript
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Auto-complétion disponible !
const users = await prisma.user.findMany();
```

### 4.4.2 Configurer le client Prisma

```typescript
// config/database.ts
import { PrismaClient } from '@prisma/client';

// Singleton pattern pour éviter les multiples instances
const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
    globalForPrisma.prisma ||
    new PrismaClient({
        log: process.env.NODE_ENV === 'development' 
            ? ['query', 'error', 'warn'] 
            : ['error'],
    });

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma;
}

// Graceful shutdown
process.on('beforeExit', async () => {
    await prisma.$disconnect();
});
```

**Configuration des logs :**

```typescript
new PrismaClient({
    log: [
        { level: 'query', emit: 'event' },
        { level: 'error', emit: 'stdout' },
        { level: 'warn', emit: 'stdout' },
    ],
});

// Écouter les requêtes
prisma.$on('query', (e) => {
    console.log('Query: ' + e.query);
    console.log('Duration: ' + e.duration + 'ms');
});
```

---

## 4.5 Migrations et gestion des données

### 4.5.1 Créer la première migration

```bash
# Créer une migration en mode développement
npx prisma migrate dev --name init

# Prisma va :
# 1. Créer le fichier de migration SQL
# 2. Appliquer la migration à la base de données
# 3. Régénérer le client Prisma
```

**Fichier généré :**

```
prisma/migrations/
└── 20240101120000_init/
    └── migration.sql
```

```sql
-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
```

### 4.5.2 Appliquer les migrations en production

```bash
# En production : utiliser migrate deploy (pas de prompt)
npx prisma migrate deploy
```

### 4.5.3 Modifier le schéma (nouvelle migration)

```prisma
// Ajouter un nouveau champ
model User {
  // ... champs existants
  phoneNumber String? @map("phone_number")  // Nouveau champ
}
```

```bash
# Créer une migration pour ce changement
npx prisma migrate dev --name add-phone-number
```

### 4.5.4 Gérer les migrations en équipe

```bash
# 1. Développeur A crée une migration
git pull
npx prisma migrate dev --name add-feature-x
git add prisma/
git commit -m "Add feature X"
git push

# 2. Développeur B récupère les changements
git pull
npx prisma migrate dev  # Applique automatiquement les nouvelles migrations
```

### 4.5.5 Reset de la base de données (développement uniquement)

```bash
# ⚠️ DANGER : Supprime toutes les données !
npx prisma migrate reset

# Équivalent à :
# 1. Supprimer la base de données
# 2. Re-créer la base de données
# 3. Appliquer toutes les migrations
# 4. Exécuter le seed (si configuré)
```

---

## 4.6 Seeding : peupler la base de données

### 4.6.1 Créer un fichier seed

```typescript
// prisma/seed.ts
import { PrismaClient, Role } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
    console.log('🌱 Seeding database...');

    // Créer des utilisateurs de test
    const users = await Promise.all([
        // Admin
        prisma.user.create({
            data: {
                email: 'admin@example.com',
                name: 'Admin User',
                passwordHash: await argon2.hash('Admin123!'),
                role: Role.ADMIN,
                isEmailVerified: true,
                emailVerifiedAt: new Date(),
            }
        }),
        
        // Utilisateur normal
        prisma.user.create({
            data: {
                email: 'user@example.com',
                name: 'Regular User',
                passwordHash: await argon2.hash('User123!'),
                role: Role.USER,
                isEmailVerified: true,
                emailVerifiedAt: new Date(),
            }
        }),
        
        // Utilisateur non vérifié
        prisma.user.create({
            data: {
                email: 'unverified@example.com',
                name: 'Unverified User',
                passwordHash: await argon2.hash('Test123!'),
                role: Role.USER,
                isEmailVerified: false,
            }
        }),
    ]);

    console.log(`✅ Created ${users.length} users`);

    // Créer des logs de connexion
    await prisma.loginLog.createMany({
        data: [
            {
                userId: users[0].id,
                ipAddress: '192.168.1.1',
                userAgent: 'Mozilla/5.0...',
                success: true,
            },
            {
                userId: users[1].id,
                ipAddress: '192.168.1.2',
                userAgent: 'Chrome...',
                success: true,
            }
        ]
    });

    console.log('✅ Created login logs');
}

main()
    .catch((e) => {
        console.error('❌ Seeding failed:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
```

### 4.6.2 Configurer le seed dans package.json

```json
{
  "name": "auth-system",
  "scripts": {
    "dev": "nodemon src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js"
  },
  "prisma": {
    "seed": "ts-node prisma/seed.ts"
  }
}
```

### 4.6.3 Exécuter le seed

```bash
# Exécuter le seed manuellement
npx prisma db seed

# Ou avec reset (supprime + recrée + seed)
npx prisma migrate reset
```

---

## 4.7 Opérations CRUD de base

### 4.7.1 Create (Créer)

```typescript
// Créer un utilisateur
const user = await prisma.user.create({
    data: {
        email: 'new@example.com',
        name: 'New User',
        passwordHash: await argon2.hash('password123'),
    }
});

// Créer avec relation
const user = await prisma.user.create({
    data: {
        email: 'new@example.com',
        name: 'New User',
        passwordHash: await argon2.hash('password123'),
        refreshTokens: {
            create: {
                token: 'xyz...',
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            }
        }
    },
    include: {
        refreshTokens: true
    }
});
```

### 4.7.2 Read (Lire)

```typescript
// Trouver par ID
const user = await prisma.user.findUnique({
    where: { id: '123' }
});

// Trouver par email
const user = await prisma.user.findUnique({
    where: { email: 'test@example.com' }
});

// Trouver avec relations
const user = await prisma.user.findUnique({
    where: { id: '123' },
    include: {
        refreshTokens: true,
        loginLogs: {
            take: 10,  // Derniers 10 logs
            orderBy: { timestamp: 'desc' }
        }
    }
});

// Sélection partielle (performances)
const user = await prisma.user.findUnique({
    where: { id: '123' },
    select: {
        id: true,
        email: true,
        name: true,
        // passwordHash n'est pas sélectionné (sécurité)
    }
});

// Trouver plusieurs
const users = await prisma.user.findMany({
    where: {
        role: Role.USER,
        isActive: true,
        email: {
            endsWith: '@gmail.com'
        }
    },
    orderBy: {
        createdAt: 'desc'
    },
    take: 20,  // Limite
    skip: 0,   // Offset (pour pagination)
});

// Compter
const count = await prisma.user.count({
    where: { role: Role.USER }
});
```

### 4.7.3 Update (Mettre à jour)

```typescript
// Mettre à jour
const user = await prisma.user.update({
    where: { id: '123' },
    data: {
        name: 'Updated Name',
        lastLoginAt: new Date(),
        loginCount: { increment: 1 }  // Incrément atomique
    }
});

// Update ou create (upsert)
const user = await prisma.user.upsert({
    where: { email: 'test@example.com' },
    update: {
        lastLoginAt: new Date()
    },
    create: {
        email: 'test@example.com',
        name: 'New User',
        passwordHash: await argon2.hash('password')
    }
});

// Mettre à jour plusieurs
const result = await prisma.user.updateMany({
    where: { isActive: false },
    data: { deletedAt: new Date() }
});
console.log(`Updated ${result.count} users`);
```

### 4.7.4 Delete (Supprimer)

```typescript
// Supprimer un utilisateur
await prisma.user.delete({
    where: { id: '123' }
});

// Supprimer plusieurs
const result = await prisma.user.deleteMany({
    where: {
        createdAt: {
            lt: new Date('2020-01-01')
        }
    }
});
console.log(`Deleted ${result.count} users`);

// Soft delete (préféré)
await prisma.user.update({
    where: { id: '123' },
    data: { deletedAt: new Date() }
});
```

---

## 4.8 Transactions Prisma

### 4.8.1 Transaction simple

```typescript
// Tout ou rien : les deux opérations réussissent ou échouent ensemble
const result = await prisma.$transaction([
    prisma.user.create({
        data: {
            email: 'user@example.com',
            name: 'User',
            passwordHash: await argon2.hash('password')
        }
    }),
    prisma.loginLog.create({
        data: {
            userId: 'user-id',
            ipAddress: '127.0.0.1',
            userAgent: 'Browser',
            success: true
        }
    })
]);
```

### 4.8.2 Transaction interactive

```typescript
// Transaction avec logique personnalisée
const user = await prisma.$transaction(async (tx) => {
    // 1. Créer l'utilisateur
    const newUser = await tx.user.create({
        data: {
            email: 'user@example.com',
            name: 'User',
            passwordHash: await argon2.hash('password')
        }
    });

    // 2. Créer un token de vérification
    const token = await tx.emailVerificationToken.create({
        data: {
            userId: newUser.id,
            token: generateToken(),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
    });

    // 3. Logger l'événement
    await tx.loginLog.create({
        data: {
            userId: newUser.id,
            ipAddress: req.ip,
            userAgent: req.get('user-agent'),
            success: true
        }
    });

    // Retourner le résultat
    return { user: newUser, verificationToken: token };
});

// Si une erreur survient, tout est annulé (rollback)
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. Prisma offre type-safety, auto-complétion et migrations intégrées
2. Le schema.prisma est la source de vérité unique
3. Utiliser `npx prisma migrate dev` en développement
4. Utiliser `npx prisma migrate deploy` en production
5. Les relations Prisma simplifient les jointures
6. Toujours utiliser des transactions pour les opérations critiques
7. Le seeding facilite le développement et les tests

---

## 🎯 Quiz du chapitre

**Question 1 :** Quelle est la différence entre `findUnique` et `findFirst` ?

<details>
<summary>Voir la réponse</summary>

- `findUnique` : Cherche sur un champ unique (@unique ou @id), retourne null si non trouvé
- `findFirst` : Peut chercher sur n'importe quel champ, retourne le premier résultat ou null
</details>

**Question 2 :** Pourquoi utiliser des transactions ?

<details>
<summary>Voir la réponse</summary>

Pour garantir la cohérence des données : soit toutes les opérations réussissent, soit aucune n'est appliquée (rollback automatique en cas d'erreur).
</details>

---

**Prochaine étape :** [Chapitre 5 - API d'inscription (Register)](./chapitre-5-api-inscription.md)

