# Chapitre 2 : Architecture générale d'un système d'authentification

## 📋 Dans ce chapitre

- Les composants essentiels d'un système d'authentification
- Architecture backend, frontend et base de données
- Les flux de connexion typiques
- Patterns architecturaux courants
- Comment concevoir un système scalable

---

## 2.1 Vue d'ensemble : les trois piliers

Un système d'authentification robuste repose sur trois composants interdépendants :

```
┌─────────────────────────────────────────────────────┐
│                    FRONTEND                         │
│  (Interface utilisateur, formulaires, état)         │
└────────────┬────────────────────────────────────────┘
             │
             │ HTTPS (TLS/SSL)
             │
┌────────────▼────────────────────────────────────────┐
│                    BACKEND                          │
│  (API, logique métier, validation, tokens)          │
└────────────┬────────────────────────────────────────┘
             │
             │ Queries sécurisées
             │
┌────────────▼────────────────────────────────────────┐
│                 BASE DE DONNÉES                     │
│  (Stockage utilisateurs, sessions, tokens)          │
└─────────────────────────────────────────────────────┘
```

---

## 2.2 Le Frontend : l'interface utilisateur

### 2.2.1 Responsabilités du frontend

Le frontend est le point d'entrée de l'utilisateur. Ses responsabilités :

1. **Collecte des credentials**
   - Formulaires de login/register
   - Validation côté client (UX)
   - Gestion des erreurs utilisateur

2. **Gestion de l'état d'authentification**
   - Stockage sécurisé des tokens
   - Persistance de la session
   - État global (connecté/déconnecté)

3. **Communication avec le backend**
   - Envoi des credentials
   - Réception et stockage des tokens
   - Inclusion du token dans les requêtes

4. **Expérience utilisateur**
   - Redirections (pages publiques vs protégées)
   - Feedbacks visuels
   - Gestion du loading et des erreurs

### 2.2.2 Architecture frontend typique (React)

```
src/
├── components/
│   ├── auth/
│   │   ├── LoginForm.tsx          # Formulaire de connexion
│   │   ├── RegisterForm.tsx       # Formulaire d'inscription
│   │   └── ProtectedRoute.tsx     # HOC pour routes protégées
│   └── layout/
│       ├── Header.tsx              # Navigation avec état auth
│       └── UserMenu.tsx
├── contexts/
│   └── AuthContext.tsx             # Context API pour l'état global
├── hooks/
│   ├── useAuth.ts                  # Hook custom d'authentification
│   └── useUser.ts                  # Hook pour données utilisateur
├── services/
│   └── api/
│       └── auth.ts                 # Appels API authentification
└── utils/
    ├── auth.ts                     # Helpers (getToken, isAuthenticated...)
    └── validators.ts               # Validation des formulaires
```

### 2.2.3 Exemple : AuthContext React

```typescript
// contexts/AuthContext.tsx
import React, { createContext, useState, useEffect } from 'react';

interface User {
    id: string;
    email: string;
    role: string;
}

interface AuthContextType {
    user: User | null;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
    isAuthenticated: boolean;
    isLoading: boolean;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Vérifier si un token existe au chargement
    useEffect(() => {
        checkAuth();
    }, []);

    async function checkAuth() {
        try {
            // Le cookie sera automatiquement envoyé
            const response = await fetch('/api/auth/me', {
                credentials: 'include'
            });
            if (response.ok) {
                const userData = await response.json();
                setUser(userData);
            }
        } catch (error) {
            console.error('Auth check failed:', error);
        } finally {
            setIsLoading(false);
        }
    }

    async function login(email: string, password: string) {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',  // Important pour les cookies
            body: JSON.stringify({ email, password })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message);
        }

        const userData = await response.json();
        setUser(userData.user);
    }

    function logout() {
        fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include'
        });
        setUser(null);
    }

    return (
        <AuthContext.Provider value={{
            user,
            login,
            logout,
            isAuthenticated: !!user,
            isLoading
        }}>
            {children}
        </AuthContext.Provider>
    );
}

// Hook custom pour utiliser facilement le contexte
export function useAuth() {
    const context = React.useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within AuthProvider');
    }
    return context;
}
```

### 2.2.4 Composant de route protégée

```typescript
// components/auth/ProtectedRoute.tsx
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

interface ProtectedRouteProps {
    children: React.ReactNode;
    requiredRole?: string;
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
    const { user, isAuthenticated, isLoading } = useAuth();

    if (isLoading) {
        return <div>Loading...</div>;
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }

    if (requiredRole && user?.role !== requiredRole) {
        return <Navigate to="/unauthorized" replace />;
    }

    return <>{children}</>;
}

// Utilisation
<Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/dashboard" element={
        <ProtectedRoute>
            <Dashboard />
        </ProtectedRoute>
    } />
    <Route path="/admin" element={
        <ProtectedRoute requiredRole="admin">
            <AdminPanel />
        </ProtectedRoute>
    } />
</Routes>
```

---

## 2.3 Le Backend : le cerveau du système

### 2.3.1 Responsabilités du backend

Le backend est le garant de la sécurité. Il doit :

1. **Valider et nettoyer les entrées**
   - Validation stricte (email, format mot de passe)
   - Protection contre les injections
   - Rate limiting

2. **Gérer les credentials**
   - Hashing sécurisé des mots de passe
   - Vérification des credentials
   - Rotation des secrets

3. **Générer et valider les tokens**
   - Création de JWT ou sessions
   - Vérification de la signature
   - Gestion de l'expiration

4. **Contrôler les accès**
   - Middleware d'authentification
   - Vérification des permissions
   - Logs d'audit

### 2.3.2 Architecture backend typique (Node.js/Express)

```
src/
├── config/
│   ├── database.ts                 # Configuration DB
│   └── env.ts                      # Variables d'environnement
├── middleware/
│   ├── auth.ts                     # Vérification du token
│   ├── rateLimiter.ts              # Protection brute-force
│   └── validator.ts                # Validation des entrées
├── routes/
│   ├── auth.ts                     # Routes d'authentification
│   └── user.ts                     # Routes utilisateur
├── controllers/
│   └── auth.controller.ts          # Logique métier auth
├── services/
│   ├── auth.service.ts             # Services d'authentification
│   ├── email.service.ts            # Envoi d'emails
│   └── token.service.ts            # Gestion des tokens
├── models/
│   └── user.model.ts               # Modèle Prisma
├── utils/
│   ├── hash.ts                     # Utilitaires de hashing
│   ├── jwt.ts                      # Helpers JWT
│   └── errors.ts                   # Gestion d'erreurs custom
└── app.ts                          # Point d'entrée
```

### 2.3.3 Exemple : Architecture en couches

```typescript
// routes/auth.ts (Couche Route)
import express from 'express';
import { authController } from '../controllers/auth.controller';
import { validateLogin, validateRegister } from '../middleware/validator';
import { rateLimiter } from '../middleware/rateLimiter';

const router = express.Router();

router.post('/register', validateRegister, authController.register);
router.post('/login', rateLimiter, validateLogin, authController.login);
router.post('/logout', authController.logout);
router.get('/me', authMiddleware, authController.getMe);

export default router;
```

```typescript
// controllers/auth.controller.ts (Couche Controller)
import { Request, Response } from 'express';
import { authService } from '../services/auth.service';

export const authController = {
    async register(req: Request, res: Response) {
        try {
            const { email, password, name } = req.body;
            const result = await authService.register(email, password, name);
            
            // Définir le cookie httpOnly
            res.cookie('token', result.token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 7 * 24 * 60 * 60 * 1000  // 7 jours
            });

            res.status(201).json({
                user: result.user,
                message: 'Registration successful'
            });
        } catch (error) {
            res.status(400).json({ error: error.message });
        }
    },

    async login(req: Request, res: Response) {
        try {
            const { email, password } = req.body;
            const result = await authService.login(email, password);

            res.cookie('token', result.token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 7 * 24 * 60 * 60 * 1000
            });

            res.json({
                user: result.user,
                message: 'Login successful'
            });
        } catch (error) {
            res.status(401).json({ error: 'Invalid credentials' });
        }
    },

    logout(req: Request, res: Response) {
        res.clearCookie('token');
        res.json({ message: 'Logout successful' });
    },

    async getMe(req: Request, res: Response) {
        try {
            const userId = req.user.id;  // Provient du middleware auth
            const user = await authService.getUserById(userId);
            res.json({ user });
        } catch (error) {
            res.status(404).json({ error: 'User not found' });
        }
    }
};
```

```typescript
// services/auth.service.ts (Couche Service)
import bcrypt from 'bcrypt';
import { prisma } from '../config/database';
import { generateToken } from '../utils/jwt';

export const authService = {
    async register(email: string, password: string, name: string) {
        // Vérifier si l'utilisateur existe déjà
        const existingUser = await prisma.user.findUnique({
            where: { email }
        });

        if (existingUser) {
            throw new Error('Email already in use');
        }

        // Hasher le mot de passe
        const passwordHash = await bcrypt.hash(password, 12);

        // Créer l'utilisateur
        const user = await prisma.user.create({
            data: {
                email,
                name,
                passwordHash
            },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                createdAt: true
            }
        });

        // Générer le token
        const token = generateToken({
            userId: user.id,
            email: user.email,
            role: user.role
        });

        return { user, token };
    },

    async login(email: string, password: string) {
        // Récupérer l'utilisateur
        const user = await prisma.user.findUnique({
            where: { email }
        });

        if (!user) {
            throw new Error('Invalid credentials');
        }

        // Vérifier le mot de passe
        const isValidPassword = await bcrypt.compare(password, user.passwordHash);

        if (!isValidPassword) {
            throw new Error('Invalid credentials');
        }

        // Générer le token
        const token = generateToken({
            userId: user.id,
            email: user.email,
            role: user.role
        });

        return {
            user: {
                id: user.id,
                email: user.email,
                name: user.name,
                role: user.role
            },
            token
        };
    },

    async getUserById(id: string) {
        const user = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                createdAt: true
            }
        });

        if (!user) {
            throw new Error('User not found');
        }

        return user;
    }
};
```

### 2.3.4 Middleware d'authentification

```typescript
// middleware/auth.ts
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

interface JWTPayload {
    userId: string;
    email: string;
    role: string;
}

// Étendre le type Request pour inclure user
declare global {
    namespace Express {
        interface Request {
            user?: JWTPayload;
        }
    }
}

export function authMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
        // Récupérer le token depuis le cookie
        const token = req.cookies.token;

        if (!token) {
            return res.status(401).json({ error: 'No token provided' });
        }

        // Vérifier et décoder le token
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET!
        ) as JWTPayload;

        // Attacher les infos utilisateur à la requête
        req.user = decoded;

        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'Token expired' });
        }
        return res.status(401).json({ error: 'Invalid token' });
    }
}

// Middleware pour vérifier un rôle spécifique
export function requireRole(role: string) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }

        if (req.user.role !== role) {
            return res.status(403).json({ error: 'Insufficient permissions' });
        }

        next();
    };
}

// Utilisation
app.get('/api/admin/users', authMiddleware, requireRole('admin'), (req, res) => {
    // Seuls les admins peuvent accéder ici
});
```

---

## 2.4 La Base de Données : le coffre-fort

### 2.4.1 Responsabilités de la base de données

1. **Stockage sécurisé**
   - Utilisateurs et credentials hashés
   - Sessions actives (si session-based)
   - Tokens de refresh
   - Logs d'audit

2. **Performance**
   - Index sur les champs de recherche
   - Requêtes optimisées
   - Caching si nécessaire

3. **Intégrité des données**
   - Contraintes d'unicité (email)
   - Relations entre tables
   - Transactions ACID

### 2.4.2 Schéma de base avec Prisma

```prisma
// schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  name         String
  passwordHash String   @map("password_hash")
  role         Role     @default(USER)
  
  // 2FA
  twoFactorEnabled  Boolean @default(false) @map("two_factor_enabled")
  twoFactorSecret   String? @map("two_factor_secret")
  
  // Dates
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  lastLoginAt  DateTime? @map("last_login_at")
  
  // Relations
  refreshTokens RefreshToken[]
  loginLogs     LoginLog[]

  @@map("users")
}

model RefreshToken {
  id        String   @id @default(uuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("refresh_tokens")
}

model LoginLog {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  ipAddress String   @map("ip_address")
  userAgent String   @map("user_agent")
  success   Boolean
  timestamp DateTime @default(now())
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([timestamp])
  @@map("login_logs")
}

enum Role {
  USER
  ADMIN
  SUPER_ADMIN
}
```

### 2.4.3 Bonnes pratiques de conception

```typescript
// ✅ Utiliser des transactions pour les opérations critiques
async function registerUser(email: string, password: string, name: string) {
    return await prisma.$transaction(async (tx) => {
        // 1. Créer l'utilisateur
        const user = await tx.user.create({
            data: { email, name, passwordHash: await bcrypt.hash(password, 12) }
        });

        // 2. Logger l'événement
        await tx.loginLog.create({
            data: {
                userId: user.id,
                ipAddress: req.ip,
                userAgent: req.get('user-agent'),
                success: true
            }
        });

        return user;
    });
}

// ✅ Nettoyer régulièrement les tokens expirés
async function cleanupExpiredTokens() {
    await prisma.refreshToken.deleteMany({
        where: {
            expiresAt: {
                lt: new Date()
            }
        }
    });
}

// ✅ Utiliser des index pour les requêtes fréquentes
// Déjà défini dans le schéma avec @@index([userId])
```

---

## 2.5 Flux de connexion typiques

### 2.5.1 Flux d'inscription (Register)

```
┌──────┐                 ┌──────────┐                 ┌──────────┐
│Client│                 │ Backend  │                 │    DB    │
└──┬───┘                 └────┬─────┘                 └────┬─────┘
   │                          │                            │
   │ 1. POST /register        │                            │
   │  email, password, name   │                            │
   ├─────────────────────────>│                            │
   │                          │                            │
   │                          │ 2. Valider les données     │
   │                          │    (format, force...)      │
   │                          │                            │
   │                          │ 3. Vérifier si email       │
   │                          │    existe déjà             │
   │                          ├───────────────────────────>│
   │                          │<───────────────────────────┤
   │                          │                            │
   │                          │ 4. Hasher le mot de passe  │
   │                          │    (bcrypt/Argon2)         │
   │                          │                            │
   │                          │ 5. Créer l'utilisateur     │
   │                          ├───────────────────────────>│
   │                          │<───────────────────────────┤
   │                          │                            │
   │                          │ 6. Générer JWT             │
   │                          │                            │
   │ 7. Set-Cookie + user data│                            │
   │<─────────────────────────┤                            │
   │                          │                            │
   │ 8. Redirect /dashboard   │                            │
```

### 2.5.2 Flux de connexion (Login)

```
┌──────┐                 ┌──────────┐                 ┌──────────┐
│Client│                 │ Backend  │                 │    DB    │
└──┬───┘                 └────┬─────┘                 └────┬─────┘
   │                          │                            │
   │ 1. POST /login           │                            │
   │  email, password         │                            │
   ├─────────────────────────>│                            │
   │                          │                            │
   │                          │ 2. Vérifier rate limit     │
   │                          │    (IP, email)             │
   │                          │                            │
   │                          │ 3. Récupérer l'utilisateur │
   │                          ├───────────────────────────>│
   │                          │<───────────────────────────┤
   │                          │                            │
   │                          │ 4. Comparer les hash       │
   │                          │    bcrypt.compare()        │
   │                          │                            │
   │                          │ 5. Si valide, générer JWT  │
   │                          │                            │
   │                          │ 6. Logger la connexion     │
   │                          ├───────────────────────────>│
   │                          │                            │
   │ 7. Set-Cookie + user data│                            │
   │<─────────────────────────┤                            │
   │                          │                            │
   │ 8. Redirect /dashboard   │                            │
```

### 2.5.3 Flux de requête authentifiée

```
┌──────┐                 ┌──────────┐                 ┌──────────┐
│Client│                 │ Backend  │                 │    DB    │
└──┬───┘                 └────┬─────┘                 └────┬─────┘
   │                          │                            │
   │ 1. GET /api/profile      │                            │
   │  Cookie: token=xxx       │                            │
   ├─────────────────────────>│                            │
   │                          │                            │
   │                          │ 2. Middleware: extraire    │
   │                          │    et vérifier le token    │
   │                          │                            │
   │                          │ 3. Décoder le payload      │
   │                          │    (userId, role...)       │
   │                          │                            │
   │                          │ 4. Récupérer les données   │
   │                          ├───────────────────────────>│
   │                          │<───────────────────────────┤
   │                          │                            │
   │ 5. Retourner les données │                            │
   │<─────────────────────────┤                            │
```

---

## 2.6 Patterns architecturaux courants

### 2.6.1 Monolithe

**Description :** Toute l'application dans un seul codebase.

```
┌─────────────────────────────────┐
│         APPLICATION             │
│  ┌────────┐  ┌────────┐         │
│  │Frontend│  │Backend │         │
│  │        │  │        │         │
│  │ React  │  │Express │         │
│  └────────┘  └────────┘         │
│                  │               │
│           ┌──────▼──────┐       │
│           │  Database   │       │
│           └─────────────┘       │
└─────────────────────────────────┘
```

**✅ Avantages :**
- Simple à développer
- Facile à déployer
- Performances élevées (pas de latence réseau)

**❌ Inconvénients :**
- Difficile à scaler
- Déploiements all-or-nothing
- Couplage fort

---

### 2.6.2 Microservices

**Description :** Services indépendants communiquant par API.

```
┌──────────┐     ┌───────────────┐
│ Frontend │────>│   API Gateway │
└──────────┘     └───────┬───────┘
                         │
        ┌────────────────┼────────────────┐
        │                │                │
  ┌─────▼─────┐   ┌─────▼─────┐   ┌─────▼─────┐
  │   Auth    │   │   User    │   │  Billing  │
  │  Service  │   │  Service  │   │  Service  │
  └─────┬─────┘   └─────┬─────┘   └─────┬─────┘
        │               │               │
     ┌──▼──┐         ┌──▼──┐         ┌──▼──┐
     │ DB  │         │ DB  │         │ DB  │
     └─────┘         └─────┘         └─────┘
```

**✅ Avantages :**
- Scalabilité indépendante
- Technologies différentes par service
- Isolation des pannes

**❌ Inconvénients :**
- Complexité opérationnelle
- Latence réseau
- Gestion des transactions distribuées

---

### 2.6.3 Serverless

**Description :** Functions as a Service (FaaS).

```
┌──────────┐
│ Frontend │
└────┬─────┘
     │
     │ HTTPS
     │
┌────▼──────────────────────────────┐
│   Cloud Provider (AWS/Vercel)     │
│                                    │
│  ┌────────┐  ┌────────┐           │
│  │Lambda  │  │Lambda  │           │
│  │/login  │  │/profile│           │
│  └───┬────┘  └───┬────┘           │
│      │           │                │
│  ┌───▼───────────▼───┐            │
│  │   Database (RDS)  │            │
│  └───────────────────┘            │
└────────────────────────────────────┘
```

**✅ Avantages :**
- Auto-scaling automatique
- Paiement à l'usage
- Pas de gestion serveur

**❌ Inconvénients :**
- Cold starts
- Limitations de durée d'exécution
- Vendor lock-in

---

## 2.7 Sécuriser la communication

### 2.7.1 HTTPS obligatoire

```typescript
// ✅ Forcer HTTPS en production
app.use((req, res, next) => {
    if (process.env.NODE_ENV === 'production' && !req.secure) {
        return res.redirect('https://' + req.headers.host + req.url);
    }
    next();
});
```

### 2.7.2 CORS configuré correctement

```typescript
import cors from 'cors';

app.use(cors({
    origin: process.env.FRONTEND_URL,  // Pas de wildcard !
    credentials: true,  // Important pour les cookies
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
```

### 2.7.3 Headers de sécurité

```typescript
import helmet from 'helmet';

app.use(helmet());

// Équivalent à :
app.use(helmet.contentSecurityPolicy());
app.use(helmet.dnsPrefetchControl());
app.use(helmet.frameguard());
app.use(helmet.hidePoweredBy());
app.use(helmet.hsts());
app.use(helmet.ieNoOpen());
app.use(helmet.noSniff());
app.use(helmet.xssFilter());
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. Un système d'authentification repose sur 3 piliers : Frontend, Backend, Base de données
2. Le frontend gère l'UX et l'état, le backend la logique et la sécurité, la DB le stockage
3. L'architecture en couches (routes → controllers → services → models) améliore la maintenabilité
4. Les flux typiques (register, login, requête auth) suivent des patterns bien définis
5. Plusieurs architectures possibles : monolithe, microservices, serverless
6. La sécurité des communications (HTTPS, CORS, headers) est fondamentale

---

## 🎯 Quiz du chapitre

**Question 1 :** Pourquoi est-il important de séparer la logique métier (services) des routes ?

<details>
<summary>Voir la réponse</summary>

**Réponse :** Pour améliorer la maintenabilité, la testabilité et la réutilisabilité du code. Les services peuvent être appelés depuis différents points d'entrée (API REST, GraphQL, CLI, jobs...) sans duplication de code.
</details>

**Question 2 :** Quelle est la différence principale entre une architecture monolithique et microservices pour l'authentification ?

<details>
<summary>Voir la réponse</summary>

**Réponse :** Dans un monolithe, l'auth fait partie du même codebase. Dans les microservices, l'auth est un service indépendant qui peut être scalé séparément et maintenu par une équipe dédiée.
</details>

---

**Prochaine étape :** [Chapitre 3 - Stockage des utilisateurs et mots de passe](./chapitre-3-stockage-utilisateurs-mots-de-passe.md)

