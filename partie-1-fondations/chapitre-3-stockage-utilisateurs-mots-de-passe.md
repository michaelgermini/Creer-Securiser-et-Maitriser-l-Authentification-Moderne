# Chapitre 3 : Stockage des utilisateurs et mots de passe

## 📋 Dans ce chapitre

- Conception d'un schéma utilisateur robuste
- Comprendre le hashing, salt et pepper
- Comparaison des algorithmes : bcrypt, Argon2, PBKDF2
- Implémentation pratique
- Migration de mots de passe

---

## 3.1 Conception du schéma utilisateur

### 3.1.1 Informations essentielles

Un schéma utilisateur minimal doit contenir :

```prisma
model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String   @map("password_hash")
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  
  @@map("users")
}
```

**📝 Champs fondamentaux :**

| Champ | Type | Contraintes | Raison |
|-------|------|-------------|---------|
| `id` | UUID/Int | Primary Key, Auto-generate | Identifiant unique |
| `email` | String | Unique, Index | Identifiant de connexion |
| `passwordHash` | String | NOT NULL | Hash sécurisé (jamais en clair !) |
| `createdAt` | DateTime | Default now() | Traçabilité |
| `updatedAt` | DateTime | Auto-update | Dernière modification |

### 3.1.2 Schéma enrichi pour production

```prisma
model User {
  id           String   @id @default(uuid())
  
  // Identifiants
  email        String   @unique
  username     String?  @unique
  passwordHash String   @map("password_hash")
  
  // Profil
  name         String?
  avatar       String?
  bio          String?
  
  // Sécurité
  isEmailVerified    Boolean  @default(false) @map("is_email_verified")
  emailVerifiedAt    DateTime? @map("email_verified_at")
  passwordChangedAt  DateTime? @map("password_changed_at")
  
  // Authentification à deux facteurs
  twoFactorEnabled   Boolean  @default(false) @map("two_factor_enabled")
  twoFactorSecret    String?  @map("two_factor_secret")
  backupCodes        String[] @default([]) @map("backup_codes")
  
  // Permissions et rôles
  role         Role     @default(USER)
  permissions  String[] @default([])
  isActive     Boolean  @default(true) @map("is_active")
  isBanned     Boolean  @default(false) @map("is_banned")
  bannedAt     DateTime? @map("banned_at")
  banReason    String?  @map("ban_reason")
  
  // Tracking
  lastLoginAt  DateTime? @map("last_login_at")
  lastLoginIp  String?   @map("last_login_ip")
  loginCount   Int       @default(0) @map("login_count")
  
  // Sécurité avancée
  failedLoginAttempts Int      @default(0) @map("failed_login_attempts")
  lockedUntil         DateTime? @map("locked_until")
  
  // Dates système
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  deletedAt    DateTime? @map("deleted_at")  // Soft delete
  
  // Relations
  refreshTokens RefreshToken[]
  sessions      Session[]
  loginLogs     LoginLog[]

  @@index([email])
  @@index([createdAt])
  @@map("users")
}

enum Role {
  USER
  MODERATOR
  ADMIN
  SUPER_ADMIN
}
```

### 3.1.3 Bonnes pratiques de conception

#### ✅ Utiliser des UUIDs plutôt que des entiers auto-incrémentés

```prisma
// ❌ Mauvais : prévisible, expose le nombre d'utilisateurs
id Int @id @default(autoincrement())

// ✅ Bon : imprévisible, sécurisé
id String @id @default(uuid())
```

#### ✅ Séparer les données sensibles

Pour des raisons de performance et de sécurité, envisagez de séparer les données sensibles :

```prisma
model User {
  id    String @id @default(uuid())
  email String @unique
  name  String
  
  // Relation 1-1 avec données sensibles
  credentials UserCredentials?
}

model UserCredentials {
  userId       String   @id @map("user_id")
  passwordHash String   @map("password_hash")
  twoFactorSecret String? @map("two_factor_secret")
  backupCodes  String[] @default([])
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  
  @@map("user_credentials")
}
```

**Avantages :**
- Réduire la surface d'attaque
- Améliorer les performances (moins de colonnes dans les requêtes courantes)
- Faciliter les audits de sécurité

#### ✅ Prévoir la soft delete

```prisma
deletedAt DateTime? @map("deleted_at")

// Middleware Prisma pour exclure automatiquement les utilisateurs supprimés
prisma.$use(async (params, next) => {
  if (params.model === 'User') {
    if (params.action === 'findUnique' || params.action === 'findFirst') {
      params.action = 'findFirst';
      params.args.where.deletedAt = null;
    }
    if (params.action === 'findMany') {
      if (params.args.where) {
        params.args.where.deletedAt = null;
      } else {
        params.args.where = { deletedAt: null };
      }
    }
  }
  return next(params);
});
```

---

## 3.2 Le hashing : transformer le mot de passe

### 3.2.1 Qu'est-ce que le hashing ?

Le **hashing** est une fonction mathématique à sens unique qui transforme une donnée en une empreinte de taille fixe.

```
Fonction de hashing
───────────────────
"password123"  ──>  "5f4dcc3b5aa765d61d8327deb882cf99"
"password124"  ──>  "3c9909afec25354d551dae21590bb26e"
                    ↑
               Même un petit changement produit un hash totalement différent
```

**Propriétés fondamentales :**

1. **Déterministe :** Même entrée = même hash
2. **À sens unique :** Impossible de retrouver le mot de passe depuis le hash
3. **Avalanche effect :** Un petit changement = hash complètement différent
4. **Résistant aux collisions :** Difficile de trouver deux entrées avec le même hash

### 3.2.2 Pourquoi PAS de simple hash ?

```javascript
// ❌ DANGER : Simple hash MD5/SHA256
const hash = crypto.createHash('md5').update('password123').digest('hex');
// Résultat : "482c811da5d5b4bc6d497ffa98491e38"
```

**Problèmes :**

1. **Trop rapide** : Un attaquant peut tester des milliards de combinaisons par seconde
2. **Rainbow tables** : Tables précalculées de hash → mot de passe
3. **Pas de protection** : Même mot de passe = même hash

**Exemple d'attaque :**

```javascript
// Créer une rainbow table
const rainbowTable = {
    "5f4dcc3b5aa765d61d8327deb882cf99": "password123",
    "482c811da5d5b4bc6d497ffa98491e38": "password",
    "e10adc3949ba59abbe56e057f20f883e": "123456",
    // ... des millions d'entrées
};

// Cracker un mot de passe : instantané !
const stolenHash = "5f4dcc3b5aa765d61d8327deb882cf99";
const password = rainbowTable[stolenHash];  // "password123"
```

---

## 3.3 Le Salt : rendre chaque hash unique

### 3.3.1 Qu'est-ce qu'un salt ?

Un **salt** est une valeur aléatoire ajoutée au mot de passe avant le hashing.

```javascript
// Sans salt (vulnérable)
hash("password123") → "5f4dcc3b5aa765d61d8327deb882cf99"

// Avec salt (sécurisé)
salt = generateRandomSalt()  // "8Fy2k9pL"
hash("password123" + "8Fy2k9pL") → "a1b2c3d4e5f6..." (différent !)
```

**Principe :**

```
Utilisateur A : password123 + salt_A → hash_A
Utilisateur B : password123 + salt_B → hash_B
                   ↑
           Même mot de passe mais hash différents !
```

### 3.3.2 Implémentation avec bcrypt

```javascript
const bcrypt = require('bcrypt');

async function hashPassword(password) {
    // Le nombre 12 est le "cost factor" (plus c'est élevé, plus c'est lent)
    const saltRounds = 12;
    
    // bcrypt génère automatiquement un salt aléatoire
    const hash = await bcrypt.hash(password, saltRounds);
    
    return hash;
    // Résultat : "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYzVPR0rLu"
    //              ↑   ↑  ↑                     ↑
    //            algo cost   salt (22 chars)    hash (31 chars)
}

async function verifyPassword(password, hash) {
    // bcrypt extrait automatiquement le salt du hash pour la comparaison
    const isValid = await bcrypt.compare(password, hash);
    return isValid;
}

// Utilisation
const hash = await hashPassword("monmotdepasse");
console.log(hash); // $2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYzVPR0rLu

const isValid = await verifyPassword("monmotdepasse", hash);
console.log(isValid); // true
```

**Anatomie d'un hash bcrypt :**

```
$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYzVPR0rLu
 │   │  │                      │
 │   │  └─ Salt (22 caractères)│
 │   │                         └─ Hash (31 caractères)
 │   └─ Cost factor (2^12 = 4096 itérations)
 └─ Algorithme (2b = bcrypt)
```

### 3.3.3 Pourquoi le salt est stocké avec le hash ?

**Question fréquente :** "Si le salt est visible, n'est-ce pas dangereux ?"

**Réponse :** Non ! Le salt n'est pas un secret. Son rôle est de :
1. **Empêcher les rainbow tables** : Chaque hash nécessite une table différente
2. **Rendre chaque hash unique** : Même mot de passe = hash différent

```javascript
// Même si l'attaquant connaît le salt...
// Il doit quand même tester des millions de combinaisons
// avec 2^12 itérations par test = très lent !

for (let password of commonPasswords) {
    // 4096 itérations de hashing... très lent
    if (bcrypt.compare(password, stolenHash)) {
        // Trouvé !
    }
}
```

---

## 3.4 Le Pepper : une couche de sécurité supplémentaire

### 3.4.1 Qu'est-ce qu'un pepper ?

Un **pepper** est un secret global ajouté à tous les mots de passe, **stocké séparément de la base de données** (variable d'environnement, HSM, secrets manager).

```javascript
const PEPPER = process.env.PASSWORD_PEPPER;  // Secret global

async function hashPasswordWithPepper(password) {
    // Ajouter le pepper avant le hashing
    const pepperedPassword = password + PEPPER;
    const hash = await bcrypt.hash(pepperedPassword, 12);
    return hash;
}

async function verifyPasswordWithPepper(password, hash) {
    const pepperedPassword = password + PEPPER;
    return await bcrypt.compare(pepperedPassword, hash);
}
```

### 3.4.2 Salt vs Pepper

| | Salt | Pepper |
|---|------|--------|
| **Unique par utilisateur** | ✅ Oui | ❌ Non (global) |
| **Stocké en base** | ✅ Oui (dans le hash) | ❌ Non (secret séparé) |
| **Visible** | ✅ Oui | ❌ Non |
| **Objectif** | Unicité des hash | Protection si DB compromise |

### 3.4.3 Avantages et inconvénients du pepper

**✅ Avantages :**
- Si la base de données est volée, l'attaquant ne peut pas cracker les mots de passe sans le pepper
- Couche de défense supplémentaire

**❌ Inconvénients :**
- Si le pepper est perdu, **tous les mots de passe sont irrécupérables**
- Rotation difficile (nécessite de re-hasher tous les mots de passe)
- Complexité opérationnelle

**💡 Recommandation :**

```javascript
// ✅ Approche pragmatique : pepper optionnel et réversible
async function hashPassword(password) {
    let finalPassword = password;
    
    // Ajouter le pepper si disponible
    if (process.env.PASSWORD_PEPPER) {
        finalPassword = password + process.env.PASSWORD_PEPPER;
    }
    
    return await bcrypt.hash(finalPassword, 12);
}
```

---

## 3.5 Comparaison des algorithmes de hashing

### 3.5.1 bcrypt

**Créé en 1999**, basé sur Blowfish.

```javascript
const bcrypt = require('bcrypt');

const hash = await bcrypt.hash('password', 12);
// $2b$12$LQv3c1yqBWVHxkd0LHAkCO...
```

**✅ Avantages :**
- Très répandu et éprouvé
- Résistant aux attaques GPU (grâce à la mémoire)
- Facile à implémenter

**❌ Inconvénients :**
- Limite de 72 caractères
- Moins configurable qu'Argon2

**Temps de hashing (cost = 12) :** ~300ms

### 3.5.2 Argon2

**Créé en 2015**, gagnant de la Password Hashing Competition.

```javascript
const argon2 = require('argon2');

const hash = await argon2.hash('password', {
    type: argon2.argon2id,  // Recommandé
    memoryCost: 65536,      // 64 MB
    timeCost: 3,            // Itérations
    parallelism: 4          // Threads
});
// $argon2id$v=19$m=65536,t=3,p=4$...
```

**Trois variantes :**
- `argon2d` : Résistant aux attaques GPU (dépend des données)
- `argon2i` : Résistant aux timing attacks (indépendant des données)
- `argon2id` : **Recommandé** (hybride des deux)

**✅ Avantages :**
- Le plus sécurisé actuellement
- Configurable (mémoire, temps, parallélisme)
- Résistant aux attaques GPU et ASIC

**❌ Inconvénients :**
- Moins répandu
- Plus récent (moins de recul)
- Peut être plus lourd en ressources

**Temps de hashing (recommandations OWASP) :** ~500ms

### 3.5.3 PBKDF2

**Créé en 2000**, basé sur HMAC.

```javascript
const crypto = require('crypto');

function hashPBKDF2(password) {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16);
        crypto.pbkdf2(password, salt, 600000, 64, 'sha512', (err, derivedKey) => {
            if (err) reject(err);
            resolve({
                hash: derivedKey.toString('hex'),
                salt: salt.toString('hex')
            });
        });
    });
}

const { hash, salt } = await hashPBKDF2('password');
```

**✅ Avantages :**
- Standard (RFC 2898)
- Intégré nativement (Node.js crypto)
- Rapide

**❌ Inconvénients :**
- Moins résistant aux GPUs que bcrypt/Argon2
- Nécessite un grand nombre d'itérations (>600,000)

**Temps de hashing (600k iterations) :** ~500ms

### 3.5.4 Tableau comparatif

| Critère | bcrypt | Argon2 | PBKDF2 |
|---------|--------|--------|---------|
| **Année** | 1999 | 2015 | 2000 |
| **Sécurité** | 🟡 Bon | 🟢 Excellent | 🟡 Bon |
| **Résistance GPU** | 🟢 Bonne | 🟢 Excellente | 🟠 Moyenne |
| **Adoption** | 🟢 Très répandu | 🟡 En croissance | 🟢 Standard |
| **Complexité** | 🟢 Simple | 🟡 Moyenne | 🟢 Simple |
| **Performance** | 🟢 ~300ms | 🟡 ~500ms | 🟡 ~500ms |
| **Recommandation OWASP** | ✅ | ✅ Préféré | ✅ |

### 3.5.5 Recommandations

```javascript
// 🏆 Meilleur choix pour un nouveau projet : Argon2
const argon2 = require('argon2');

async function hashPassword(password) {
    return await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,  // 64 MB
        timeCost: 3,
        parallelism: 4
    });
}

async function verifyPassword(password, hash) {
    try {
        return await argon2.verify(hash, password);
    } catch {
        return false;
    }
}
```

```javascript
// 👍 Choix solide et éprouvé : bcrypt
const bcrypt = require('bcrypt');

async function hashPassword(password) {
    return await bcrypt.hash(password, 12);
}

async function verifyPassword(password, hash) {
    return await bcrypt.compare(password, hash);
}
```

---

## 3.6 Implémentation complète

### 3.6.1 Service de hashing avec Argon2

```typescript
// utils/hash.ts
import argon2 from 'argon2';

export class PasswordHasher {
    private static readonly CONFIG = {
        type: argon2.argon2id,
        memoryCost: 65536,  // 64 MB
        timeCost: 3,        // 3 iterations
        parallelism: 4,     // 4 threads
    };

    /**
     * Hash un mot de passe
     */
    static async hash(password: string): Promise<string> {
        // Validation
        if (!password || password.length < 8) {
            throw new Error('Password must be at least 8 characters');
        }

        if (password.length > 128) {
            throw new Error('Password too long (max 128 characters)');
        }

        // Hashing
        return await argon2.hash(password, this.CONFIG);
    }

    /**
     * Vérifie un mot de passe
     */
    static async verify(hash: string, password: string): Promise<boolean> {
        try {
            return await argon2.verify(hash, password);
        } catch (error) {
            // En cas d'erreur (hash corrompu), refuser l'accès
            return false;
        }
    }

    /**
     * Vérifie si le hash doit être régénéré (paramètres obsolètes)
     */
    static needsRehash(hash: string): boolean {
        return argon2.needsRehash(hash, this.CONFIG);
    }
}
```

### 3.6.2 Utilisation dans le service d'authentification

```typescript
// services/auth.service.ts
import { PasswordHasher } from '../utils/hash';
import { prisma } from '../config/database';

export class AuthService {
    /**
     * Inscription
     */
    static async register(email: string, password: string, name: string) {
        // 1. Vérifier si l'email existe
        const existingUser = await prisma.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            throw new Error('Email already in use');
        }

        // 2. Valider la force du mot de passe
        this.validatePasswordStrength(password);

        // 3. Hasher le mot de passe
        const passwordHash = await PasswordHasher.hash(password);

        // 4. Créer l'utilisateur
        const user = await prisma.user.create({
            data: {
                email,
                name,
                passwordHash,
            },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                createdAt: true,
            }
        });

        return user;
    }

    /**
     * Connexion
     */
    static async login(email: string, password: string) {
        // 1. Récupérer l'utilisateur
        const user = await prisma.user.findUnique({
            where: { email }
        });

        if (!user) {
            // ⚠️ Ne pas révéler si l'email existe ou non
            throw new Error('Invalid credentials');
        }

        // 2. Vérifier si le compte est actif
        if (!user.isActive) {
            throw new Error('Account is deactivated');
        }

        if (user.isBanned) {
            throw new Error('Account is banned');
        }

        // 3. Vérifier si le compte est verrouillé (rate limiting)
        if (user.lockedUntil && user.lockedUntil > new Date()) {
            const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
            throw new Error(`Account locked. Try again in ${minutes} minutes`);
        }

        // 4. Vérifier le mot de passe
        const isValidPassword = await PasswordHasher.verify(
            user.passwordHash,
            password
        );

        if (!isValidPassword) {
            // Incrémenter les tentatives échouées
            await this.handleFailedLogin(user.id);
            throw new Error('Invalid credentials');
        }

        // 5. Réinitialiser les tentatives échouées
        await prisma.user.update({
            where: { id: user.id },
            data: {
                failedLoginAttempts: 0,
                lockedUntil: null,
                lastLoginAt: new Date(),
                loginCount: { increment: 1 }
            }
        });

        // 6. Vérifier si le hash doit être régénéré (upgrade de sécurité)
        if (PasswordHasher.needsRehash(user.passwordHash)) {
            const newHash = await PasswordHasher.hash(password);
            await prisma.user.update({
                where: { id: user.id },
                data: { passwordHash: newHash }
            });
        }

        return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role
        };
    }

    /**
     * Gérer les tentatives de connexion échouées
     */
    private static async handleFailedLogin(userId: string) {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { failedLoginAttempts: true }
        });

        const attempts = (user?.failedLoginAttempts || 0) + 1;
        const MAX_ATTEMPTS = 5;

        if (attempts >= MAX_ATTEMPTS) {
            // Verrouiller le compte pour 15 minutes
            const lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
            
            await prisma.user.update({
                where: { id: userId },
                data: {
                    failedLoginAttempts: attempts,
                    lockedUntil
                }
            });
        } else {
            await prisma.user.update({
                where: { id: userId },
                data: {
                    failedLoginAttempts: attempts
                }
            });
        }
    }

    /**
     * Valider la force du mot de passe
     */
    private static validatePasswordStrength(password: string) {
        if (password.length < 8) {
            throw new Error('Password must be at least 8 characters');
        }

        if (password.length > 128) {
            throw new Error('Password too long (max 128 characters)');
        }

        // Vérifier la présence de différents types de caractères
        const hasLowerCase = /[a-z]/.test(password);
        const hasUpperCase = /[A-Z]/.test(password);
        const hasNumbers = /\d/.test(password);
        const hasSpecialChar = /[!@#$%^&*(),.?":{}|<>]/.test(password);

        const criteriaCount = [hasLowerCase, hasUpperCase, hasNumbers, hasSpecialChar]
            .filter(Boolean).length;

        if (criteriaCount < 3) {
            throw new Error(
                'Password must contain at least 3 of: lowercase, uppercase, numbers, special characters'
            );
        }

        // Vérifier contre les mots de passe courants
        const commonPasswords = ['password', '12345678', 'qwerty', 'admin123'];
        if (commonPasswords.some(common => password.toLowerCase().includes(common))) {
            throw new Error('Password is too common');
        }
    }
}
```

---

## 3.7 Migration de mots de passe

### 3.7.1 Scénario : migrer de bcrypt vers Argon2

```typescript
// Approche progressive (pas de coupure)
async function login(email: string, password: string) {
    const user = await findUser(email);
    
    // Déterminer l'algorithme actuel
    const isBcrypt = user.passwordHash.startsWith('$2b$');
    const isArgon2 = user.passwordHash.startsWith('$argon2');
    
    let isValid = false;
    
    if (isBcrypt) {
        // Vérifier avec bcrypt
        isValid = await bcrypt.compare(password, user.passwordHash);
        
        if (isValid) {
            // ✅ Profiter de la connexion pour upgrader vers Argon2
            const newHash = await argon2.hash(password);
            await updateUserHash(user.id, newHash);
        }
    } else if (isArgon2) {
        // Vérifier avec Argon2
        isValid = await argon2.verify(user.passwordHash, password);
    }
    
    return isValid;
}
```

### 3.7.2 Scénario : ajouter un pepper

```typescript
// Étape 1 : Ajouter une colonne pour tracker la version
// ALTER TABLE users ADD COLUMN password_version INT DEFAULT 1;

// Étape 2 : Fonction de vérification hybride
async function verifyPassword(user, password) {
    if (user.passwordVersion === 1) {
        // Ancienne version sans pepper
        const isValid = await argon2.verify(user.passwordHash, password);
        
        if (isValid) {
            // Upgrader vers version 2 (avec pepper)
            const newHash = await argon2.hash(password + PEPPER);
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    passwordHash: newHash,
                    passwordVersion: 2
                }
            });
        }
        
        return isValid;
    } else {
        // Version 2 avec pepper
        return await argon2.verify(user.passwordHash, password + PEPPER);
    }
}
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **JAMAIS** stocker les mots de passe en clair
2. Le **salt** rend chaque hash unique (empêche les rainbow tables)
3. Le **pepper** ajoute une couche de protection (optionnel mais recommandé)
4. **Argon2** est le meilleur choix actuel, **bcrypt** est un excellent second choix
5. Configurer le hashing pour prendre ~300-500ms (équilibre sécurité/UX)
6. Implémenter des protections contre le brute-force (rate limiting, verrouillage)
7. Permettre la migration progressive des algorithmes

---

## 🎯 Quiz du chapitre

**Question 1 :** Quelle est la différence entre salt et pepper ?

<details>
<summary>Voir la réponse</summary>

**Salt :** Unique par utilisateur, stocké dans le hash, visible
**Pepper :** Global (même pour tous), stocké séparément (variable d'environnement), secret
</details>

**Question 2 :** Pourquoi bcrypt est-il préférable à un simple SHA-256 ?

<details>
<summary>Voir la réponse</summary>

- bcrypt est intentionnellement lent (protection brute-force)
- bcrypt génère automatiquement un salt unique
- bcrypt est résistant aux attaques GPU (consommation mémoire)
- SHA-256 est trop rapide (milliards de hash/seconde)
</details>

**Question 3 :** Combien de temps devrait prendre un hash de mot de passe ?

<details>
<summary>Voir la réponse</summary>

Entre **300-500ms** selon les recommandations OWASP. Assez long pour ralentir les attaquants, assez rapide pour ne pas dégrader l'UX.
</details>

---

## 🚀 Exercice pratique

**Mission :** Implémenter un système de validation de force de mot de passe

```typescript
interface PasswordStrength {
    score: number;  // 0-5
    feedback: string[];
    isValid: boolean;
}

function evaluatePasswordStrength(password: string): PasswordStrength {
    // À implémenter !
}

// Tests
console.log(evaluatePasswordStrength('password'));
// { score: 1, feedback: ['Too common'], isValid: false }

console.log(evaluatePasswordStrength('P@ssw0rd123'));
// { score: 4, feedback: ['Good password'], isValid: true }
```

<details>
<summary>Voir la solution</summary>

```typescript
function evaluatePasswordStrength(password: string): PasswordStrength {
    let score = 0;
    const feedback: string[] = [];

    // Longueur
    if (password.length < 8) {
        feedback.push('Must be at least 8 characters');
        return { score, feedback, isValid: false };
    } else if (password.length >= 12) {
        score += 2;
    } else {
        score += 1;
    }

    // Diversité des caractères
    if (/[a-z]/.test(password)) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/\d/.test(password)) score++;
    if (/[^a-zA-Z\d]/.test(password)) score++;

    // Mots de passe courants
    const commonPasswords = ['password', 'qwerty', '123456', 'admin'];
    if (commonPasswords.some(c => password.toLowerCase().includes(c))) {
        score = Math.max(0, score - 2);
        feedback.push('Contains common patterns');
    }

    // Feedback
    if (score >= 5) feedback.push('Excellent password');
    else if (score >= 4) feedback.push('Good password');
    else if (score >= 3) feedback.push('Fair password, consider strengthening');
    else feedback.push('Weak password');

    return {
        score: Math.min(5, score),
        feedback,
        isValid: score >= 3
    };
}
```
</details>

---

**Prochaine étape :** [Chapitre 4 - Créer une base utilisateur avec Prisma](../partie-2-construire-systeme-complet/chapitre-4-base-utilisateur-prisma.md)

