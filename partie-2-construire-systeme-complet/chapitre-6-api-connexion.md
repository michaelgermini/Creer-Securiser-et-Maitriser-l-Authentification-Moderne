# Chapitre 6 : API de connexion (Login)

## 📋 Dans ce chapitre

- Conception d'une API de connexion sécurisée
- Vérification des credentials
- Génération et gestion des JWT
- Sessions alternatives
- Gestion des erreurs de connexion
- Protection contre les attaques

---

## 6.1 Flux de connexion complet

```
┌─────────┐               ┌──────────┐              ┌──────────┐
│ Client  │               │ Backend  │              │    DB    │
└────┬────┘               └─────┬────┘              └─────┬────┘
     │                          │                         │
     │ POST /api/auth/login     │                         │
     │ {email, password}        │                         │
     ├─────────────────────────>│                         │
     │                          │                         │
     │                          │ 1. Vérifier rate limit  │
     │                          │    (IP + email)         │
     │                          │                         │
     │                          │ 2. Récupérer l'user     │
     │                          ├────────────────────────>│
     │                          │<────────────────────────┤
     │                          │                         │
     │                          │ 3. Vérifier compte actif│
     │                          │    (banned, locked...)  │
     │                          │                         │
     │                          │ 4. Comparer les hash    │
     │                          │    bcrypt.compare()     │
     │                          │                         │
     │                          │ 5. Si invalide,         │
     │                          │    incrémenter échecs   │
     │                          ├────────────────────────>│
     │                          │                         │
     │                          │ 6. Si valide,           │
     │                          │    reset échecs         │
     │                          │    update lastLogin     │
     │                          ├────────────────────────>│
     │                          │                         │
     │                          │ 7. Générer JWT          │
     │                          │                         │
     │                          │ 8. Logger la connexion  │
     │                          ├────────────────────────>│
     │                          │                         │
     │ 200 OK                   │                         │
     │ Set-Cookie: token=...    │                         │
     │ {user: {...}}            │                         │
     │<─────────────────────────┤                         │
```

---

## 6.2 Implémentation complète

### 6.2.1 Schéma de validation

```typescript
// validators/auth.validator.ts
import { z } from 'zod';

export const loginSchema = z.object({
    email: z
        .string()
        .email('Invalid email format')
        .toLowerCase()
        .trim(),
    
    password: z
        .string()
        .min(1, 'Password is required'),
    
    // Optionnel : remember me
    rememberMe: z
        .boolean()
        .optional()
        .default(false),
});

export type LoginInput = z.infer<typeof loginSchema>;
```

### 6.2.2 Controller de connexion

```typescript
// controllers/auth.controller.ts
import { Request, Response } from 'express';
import { authService } from '../services/auth.service';
import { generateToken, generateRefreshToken } from '../utils/jwt';

export const authController = {
    async login(req: Request, res: Response) {
        try {
            const { email, password, rememberMe } = req.body;
            const ipAddress = req.ip || req.socket.remoteAddress;
            const userAgent = req.get('user-agent') || 'unknown';
            
            // Authentifier l'utilisateur
            const user = await authService.login(
                email,
                password,
                ipAddress!,
                userAgent
            );
            
            // Générer les tokens
            const accessToken = generateToken({
                userId: user.id,
                email: user.email,
                role: user.role
            }, rememberMe ? '7d' : '15m');  // 7 jours si "remember me", sinon 15 minutes
            
            const refreshToken = await generateRefreshToken(user.id);
            
            // Définir les cookies
            res.cookie('accessToken', accessToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: rememberMe ? 7 * 24 * 60 * 60 * 1000 : 15 * 60 * 1000
            });
            
            res.cookie('refreshToken', refreshToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 30 * 24 * 60 * 60 * 1000,  // 30 jours
                path: '/api/auth/refresh'  // Accessible uniquement pour le endpoint refresh
            });
            
            // Réponse
            res.json({
                message: 'Login successful',
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                    isEmailVerified: user.isEmailVerified,
                    twoFactorEnabled: user.twoFactorEnabled
                }
            });
        } catch (error: any) {
            console.error('Login error:', error);
            
            // Messages d'erreur génériques pour la sécurité
            if (error.message.includes('Invalid credentials')) {
                return res.status(401).json({
                    error: 'Invalid email or password'
                });
            }
            
            if (error.message.includes('Account locked')) {
                return res.status(423).json({
                    error: error.message
                });
            }
            
            if (error.message.includes('Account banned')) {
                return res.status(403).json({
                    error: 'Your account has been suspended. Please contact support.'
                });
            }
            
            res.status(500).json({
                error: 'Login failed. Please try again.'
            });
        }
    },
    
    async logout(req: Request, res: Response) {
        try {
            // Révoquer le refresh token si présent
            const refreshToken = req.cookies.refreshToken;
            if (refreshToken) {
                await authService.revokeRefreshToken(refreshToken);
            }
            
            // Supprimer les cookies
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            res.json({ message: 'Logout successful' });
        } catch (error) {
            console.error('Logout error:', error);
            res.status(500).json({ error: 'Logout failed' });
        }
    },
    
    async getMe(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            const user = await authService.getUserById(userId);
            
            res.json({ user });
        } catch (error) {
            res.status(404).json({ error: 'User not found' });
        }
    }
};
```

### 6.2.3 Service d'authentification

```typescript
// services/auth.service.ts
import { prisma } from '../config/database';
import { PasswordHasher } from '../utils/hash';

export const authService = {
    async login(
        email: string,
        password: string,
        ipAddress: string,
        userAgent: string
    ) {
        // 1. Récupérer l'utilisateur
        const user = await prisma.user.findUnique({
            where: { email }
        });
        
        if (!user) {
            // Logger la tentative échouée (pour analytics)
            await this.logFailedLogin(email, ipAddress, userAgent, 'User not found');
            throw new Error('Invalid credentials');
        }
        
        // 2. Vérifier si le compte est banni
        if (user.isBanned) {
            await this.logFailedLogin(email, ipAddress, userAgent, 'Account banned');
            throw new Error('Account banned');
        }
        
        // 3. Vérifier si le compte est actif
        if (!user.isActive) {
            await this.logFailedLogin(email, ipAddress, userAgent, 'Account inactive');
            throw new Error('Account inactive');
        }
        
        // 4. Vérifier si le compte est verrouillé
        if (user.lockedUntil && user.lockedUntil > new Date()) {
            const remainingMinutes = Math.ceil(
                (user.lockedUntil.getTime() - Date.now()) / 60000
            );
            
            await this.logFailedLogin(email, ipAddress, userAgent, 'Account locked');
            throw new Error(
                `Account locked due to multiple failed attempts. Try again in ${remainingMinutes} minutes.`
            );
        }
        
        // 5. Vérifier le mot de passe
        const isValidPassword = await PasswordHasher.verify(
            user.passwordHash,
            password
        );
        
        if (!isValidPassword) {
            // Incrémenter les tentatives échouées
            await this.handleFailedLogin(user.id, ipAddress, userAgent);
            throw new Error('Invalid credentials');
        }
        
        // 6. Connexion réussie : réinitialiser les compteurs
        await prisma.user.update({
            where: { id: user.id },
            data: {
                failedLoginAttempts: 0,
                lockedUntil: null,
                lastLoginAt: new Date(),
                lastLoginIp: ipAddress,
                loginCount: { increment: 1 }
            }
        });
        
        // 7. Logger la connexion réussie
        await prisma.loginLog.create({
            data: {
                userId: user.id,
                ipAddress,
                userAgent,
                success: true
            }
        });
        
        // 8. Vérifier si le hash doit être mis à jour (upgrade d'algorithme)
        if (PasswordHasher.needsRehash(user.passwordHash)) {
            const newHash = await PasswordHasher.hash(password);
            await prisma.user.update({
                where: { id: user.id },
                data: { passwordHash: newHash }
            });
        }
        
        return user;
    },
    
    /**
     * Gérer une tentative de connexion échouée
     */
    async handleFailedLogin(
        userId: string,
        ipAddress: string,
        userAgent: string
    ): Promise<void> {
        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { failedLoginAttempts: true, email: true }
        });
        
        if (!user) return;
        
        const attempts = user.failedLoginAttempts + 1;
        const MAX_ATTEMPTS = 5;
        const LOCK_DURATION_MINUTES = 15;
        
        // Logger l'échec
        await prisma.loginLog.create({
            data: {
                userId,
                ipAddress,
                userAgent,
                success: false,
                failureReason: 'Invalid password'
            }
        });
        
        if (attempts >= MAX_ATTEMPTS) {
            // Verrouiller le compte
            const lockedUntil = new Date(
                Date.now() + LOCK_DURATION_MINUTES * 60 * 1000
            );
            
            await prisma.user.update({
                where: { id: userId },
                data: {
                    failedLoginAttempts: attempts,
                    lockedUntil
                }
            });
            
            // Envoyer un email d'alerte (optionnel)
            // await emailService.sendAccountLockedEmail(user.email);
        } else {
            // Incrémenter le compteur
            await prisma.user.update({
                where: { id: userId },
                data: {
                    failedLoginAttempts: attempts
                }
            });
        }
    },
    
    /**
     * Logger une tentative échouée sans userId
     */
    async logFailedLogin(
        email: string,
        ipAddress: string,
        userAgent: string,
        reason: string
    ): Promise<void> {
        // On pourrait logger dans une table séparée pour l'analytics
        console.warn(`Failed login attempt: ${email} from ${ipAddress} - ${reason}`);
    },
    
    /**
     * Récupérer un utilisateur par ID
     */
    async getUserById(id: string) {
        const user = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                avatar: true,
                isEmailVerified: true,
                twoFactorEnabled: true,
                createdAt: true,
                lastLoginAt: true,
            }
        });
        
        if (!user) {
            throw new Error('User not found');
        }
        
        return user;
    },
    
    /**
     * Révoquer un refresh token
     */
    async revokeRefreshToken(token: string): Promise<void> {
        await prisma.refreshToken.updateMany({
            where: { token },
            data: { revokedAt: new Date() }
        });
    }
};
```

---

## 6.3 Génération et gestion des JWT

### 6.3.1 Utilitaires JWT

```typescript
// utils/jwt.ts
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { prisma } from '../config/database';

const JWT_SECRET = process.env.JWT_SECRET!;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET!;

interface JWTPayload {
    userId: string;
    email: string;
    role: string;
}

/**
 * Générer un access token
 */
export function generateToken(
    payload: JWTPayload,
    expiresIn: string = '15m'
): string {
    return jwt.sign(payload, JWT_SECRET, {
        expiresIn,
        issuer: 'auth-service',
        audience: 'api'
    });
}

/**
 * Vérifier un access token
 */
export function verifyToken(token: string): JWTPayload {
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            issuer: 'auth-service',
            audience: 'api'
        }) as JWTPayload;
        
        return decoded;
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            throw new Error('Token expired');
        }
        if (error instanceof jwt.JsonWebTokenError) {
            throw new Error('Invalid token');
        }
        throw error;
    }
}

/**
 * Générer un refresh token et le stocker en base
 */
export async function generateRefreshToken(userId: string): Promise<string> {
    // Générer un token aléatoire sécurisé
    const token = crypto.randomBytes(40).toString('hex');
    
    // Stocker en base
    await prisma.refreshToken.create({
        data: {
            token,
            userId,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)  // 30 jours
        }
    });
    
    return token;
}

/**
 * Vérifier un refresh token
 */
export async function verifyRefreshToken(token: string): Promise<string> {
    const refreshToken = await prisma.refreshToken.findUnique({
        where: { token },
        include: { user: true }
    });
    
    if (!refreshToken) {
        throw new Error('Invalid refresh token');
    }
    
    if (refreshToken.revokedAt) {
        throw new Error('Refresh token has been revoked');
    }
    
    if (refreshToken.expiresAt < new Date()) {
        throw new Error('Refresh token expired');
    }
    
    return refreshToken.userId;
}
```

### 6.3.2 Middleware d'authentification

```typescript
// middleware/auth.ts
import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt';

// Étendre le type Request
declare global {
    namespace Express {
        interface Request {
            user?: {
                userId: string;
                email: string;
                role: string;
            };
        }
    }
}

/**
 * Middleware pour vérifier l'access token
 */
export function authMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        // Récupérer le token depuis le cookie
        const token = req.cookies.accessToken;
        
        if (!token) {
            return res.status(401).json({
                error: 'Authentication required',
                code: 'NO_TOKEN'
            });
        }
        
        // Vérifier et décoder le token
        const decoded = verifyToken(token);
        
        // Attacher les infos utilisateur à la requête
        req.user = decoded;
        
        next();
    } catch (error: any) {
        if (error.message === 'Token expired') {
            return res.status(401).json({
                error: 'Token expired',
                code: 'TOKEN_EXPIRED'
            });
        }
        
        return res.status(401).json({
            error: 'Invalid token',
            code: 'INVALID_TOKEN'
        });
    }
}

/**
 * Middleware pour vérifier un rôle spécifique
 */
export function requireRole(...roles: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                error: 'Insufficient permissions',
                required: roles,
                current: req.user.role
            });
        }
        
        next();
    };
}

/**
 * Middleware optionnel (n'échoue pas si pas de token)
 */
export function optionalAuth(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const token = req.cookies.accessToken;
        if (token) {
            const decoded = verifyToken(token);
            req.user = decoded;
        }
    } catch (error) {
        // Ignorer les erreurs, ce middleware est optionnel
    }
    next();
}
```

### 6.3.3 Endpoint de rafraîchissement du token

```typescript
// controllers/auth.controller.ts (suite)
export const authController = {
    // ... login, logout, getMe
    
    async refreshToken(req: Request, res: Response) {
        try {
            const refreshToken = req.cookies.refreshToken;
            
            if (!refreshToken) {
                return res.status(401).json({ error: 'Refresh token required' });
            }
            
            // Vérifier le refresh token
            const userId = await verifyRefreshToken(refreshToken);
            
            // Récupérer l'utilisateur
            const user = await authService.getUserById(userId);
            
            // Générer un nouveau access token
            const newAccessToken = generateToken({
                userId: user.id,
                email: user.email,
                role: user.role
            });
            
            // Mettre à jour le cookie
            res.cookie('accessToken', newAccessToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 15 * 60 * 1000  // 15 minutes
            });
            
            res.json({
                message: 'Token refreshed successfully'
            });
        } catch (error: any) {
            console.error('Refresh token error:', error);
            
            // Supprimer les cookies en cas d'erreur
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            res.status(401).json({
                error: 'Invalid or expired refresh token'
            });
        }
    }
};
```

### 6.3.4 Routes complètes

```typescript
// routes/auth.routes.ts
import express from 'express';
import { authController } from '../controllers/auth.controller';
import { validate } from '../middleware/validator';
import { loginSchema, registerSchema } from '../validators/auth.validator';
import { authMiddleware, requireRole } from '../middleware/auth';
import { rateLimiter } from '../middleware/rateLimiter';

const router = express.Router();

// Inscription
router.post(
    '/register',
    rateLimiter({ windowMs: 15 * 60 * 1000, max: 5 }),
    validate(registerSchema),
    authController.register
);

// Connexion
router.post(
    '/login',
    rateLimiter({ windowMs: 15 * 60 * 1000, max: 10 }),
    validate(loginSchema),
    authController.login
);

// Déconnexion
router.post('/logout', authController.logout);

// Rafraîchir le token
router.post('/refresh', authController.refreshToken);

// Récupérer l'utilisateur courant
router.get('/me', authMiddleware, authController.getMe);

// Exemple de route protégée par rôle
router.get(
    '/admin/users',
    authMiddleware,
    requireRole('ADMIN', 'SUPER_ADMIN'),
    (req, res) => {
        res.json({ message: 'Admin access granted' });
    }
);

export default router;
```

---

## 6.4 Gestion des erreurs de connexion

### 6.4.1 Messages d'erreur sécurisés

**❌ Mauvais (révèle trop d'informations) :**

```typescript
if (!user) {
    return res.status(404).json({ error: 'Email not found' });
}
if (!isValidPassword) {
    return res.status(401).json({ error: 'Wrong password' });
}
```

**✅ Bon (message générique) :**

```typescript
if (!user || !isValidPassword) {
    // Même message dans les deux cas
    return res.status(401).json({ error: 'Invalid email or password' });
}
```

### 6.4.2 Timing attacks

**Problème :** La vérification du hash prend plus de temps si l'utilisateur existe.

**❌ Vulnérable :**

```typescript
const user = await prisma.user.findUnique({ where: { email } });
if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
}

// Si on arrive ici, l'utilisateur existe (timing différent)
const isValid = await bcrypt.compare(password, user.passwordHash);
```

**✅ Résistant :**

```typescript
const user = await prisma.user.findUnique({ where: { email } });

// Toujours exécuter bcrypt.compare (même si user null)
const dummyHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyYzVPR0rLu';
const isValid = user 
    ? await bcrypt.compare(password, user.passwordHash)
    : await bcrypt.compare(password, dummyHash);  // Fake check

if (!user || !isValid) {
    return res.status(401).json({ error: 'Invalid credentials' });
}
```

### 6.4.3 Rate limiting avancé

```typescript
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { createClient } from 'redis';

// Créer un client Redis
const redisClient = createClient({
    url: process.env.REDIS_URL
});

// Rate limiter global (par IP)
export const loginLimiterGlobal = rateLimit({
    store: new RedisStore({
        client: redisClient,
        prefix: 'rl:login:ip:'
    }),
    windowMs: 15 * 60 * 1000,  // 15 minutes
    max: 10,  // 10 tentatives par IP
    message: 'Too many login attempts from this IP. Please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Rate limiter par email (nécessite middleware custom)
export async function loginLimiterByEmail(
    req: Request,
    res: Response,
    next: NextFunction
) {
    const email = req.body.email;
    if (!email) return next();
    
    const key = `rl:login:email:${email}`;
    const attempts = await redisClient.incr(key);
    
    if (attempts === 1) {
        await redisClient.expire(key, 15 * 60);  // 15 minutes
    }
    
    if (attempts > 5) {
        return res.status(429).json({
            error: 'Too many login attempts for this account. Please try again later.'
        });
    }
    
    next();
}
```

---

## 6.5 Alternatives : Sessions au lieu de JWT

### 6.5.1 Session avec express-session et Redis

```typescript
import session from 'express-session';
import RedisStore from 'connect-redis';
import { createClient } from 'redis';

// Client Redis
const redisClient = createClient({
    url: process.env.REDIS_URL
});
await redisClient.connect();

// Configuration des sessions
app.use(session({
    store: new RedisStore({ client: redisClient }),
    secret: process.env.SESSION_SECRET!,
    resave: false,
    saveUninitialized: false,
    name: 'sessionId',
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000  // 7 jours
    }
}));

// Controller avec sessions
export const authController = {
    async login(req: Request, res: Response) {
        const { email, password } = req.body;
        
        const user = await authService.login(email, password, req.ip!, req.get('user-agent')!);
        
        // Stocker l'utilisateur dans la session
        req.session.userId = user.id;
        req.session.role = user.role;
        
        res.json({ message: 'Login successful', user });
    },
    
    async logout(req: Request, res: Response) {
        req.session.destroy((err) => {
            if (err) {
                return res.status(500).json({ error: 'Logout failed' });
            }
            res.clearCookie('sessionId');
            res.json({ message: 'Logout successful' });
        });
    }
};

// Middleware d'authentification
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    next();
}
```

### 6.5.2 JWT vs Sessions : comparaison

| Critère | JWT | Sessions |
|---------|-----|----------|
| **Stockage serveur** | ❌ Non (stateless) | ✅ Oui (Redis/DB) |
| **Scalabilité** | ✅ Excellent | 🟡 Bon (avec Redis) |
| **Révocation** | ❌ Difficile | ✅ Facile |
| **Taille** | 🟡 Large | ✅ Petite (ID) |
| **Sécurité XSS** | ✅ Oui (httpOnly) | ✅ Oui (httpOnly) |
| **CSRF** | ✅ Résistant | 🟡 Nécessite protection |
| **Microservices** | ✅ Idéal | 🟡 Complexe |
| **Coût** | ✅ Aucun | 🟡 Redis |

**💡 Recommandation :**
- **JWT** pour les API, microservices, applications mobiles
- **Sessions** pour les applications monolithiques, forte sécurité

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Messages d'erreur génériques** pour éviter l'énumération
2. **Rate limiting** obligatoire (par IP et par email)
3. **Verrouillage de compte** après N tentatives échouées
4. **Résistance aux timing attacks** (toujours exécuter le hash check)
5. **Access tokens courts** (15min) + refresh tokens longs (30 jours)
6. **Cookies httpOnly** pour stocker les tokens
7. **Logger toutes les tentatives** de connexion (audit)
8. **Mettre à jour lastLoginAt** et loginCount

---

## 🎯 Quiz du chapitre

**Question 1 :** Pourquoi utiliser deux types de tokens (access + refresh) ?

<details>
<summary>Voir la réponse</summary>

**Access token court (15min) :** Limiter la fenêtre d'exploitation si volé
**Refresh token long (30 jours) :** Éviter de redemander le mot de passe à l'utilisateur

Le refresh token peut être révoqué en base, pas l'access token (stateless).
</details>

**Question 2 :** Que faire après 5 tentatives de connexion échouées ?

<details>
<summary>Voir la réponse</summary>

Verrouiller temporairement le compte (15-30 minutes) et envoyer un email d'alerte à l'utilisateur.
</details>

---

**Prochaine étape :** [Chapitre 7 - API de déconnexion et rafraîchissement de token](./chapitre-7-api-deconnexion-refresh.md)

