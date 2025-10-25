# Chapitre 14 : Sécuriser les API REST et GraphQL

## 📋 Dans ce chapitre

- Middleware d'authentification avancé
- API REST : bonnes pratiques de sécurité
- GraphQL : défis spécifiques
- Rate limiting par endpoint
- Tests automatisés de sécurité

---

## 14.1 Middleware d'authentification complet

### 14.1.1 Middleware modulaire

```typescript
// middleware/auth.ts
import { Request, Response, NextFunction } from 'express';
import { verifyToken } from '../utils/jwt';
import { prisma } from '../config/database';

/**
 * Middleware d'authentification de base
 */
export async function authenticate(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        // 1. Extraire le token (Bearer ou Cookie)
        const token = extractToken(req);
        
        if (!token) {
            return res.status(401).json({
                error: 'Authentication required',
                code: 'NO_TOKEN'
            });
        }
        
        // 2. Vérifier le token
        const payload = verifyToken(token);
        
        // 3. (Optionnel) Vérifier en base si l'utilisateur existe toujours
        const user = await prisma.user.findUnique({
            where: { id: payload.userId },
            select: {
                id: true,
                email: true,
                role: true,
                isActive: true,
                isBanned: true
            }
        });
        
        if (!user) {
            return res.status(401).json({
                error: 'User not found',
                code: 'USER_NOT_FOUND'
            });
        }
        
        if (!user.isActive || user.isBanned) {
            return res.status(403).json({
                error: 'Account suspended',
                code: 'ACCOUNT_SUSPENDED'
            });
        }
        
        // 4. Attacher les infos utilisateur à la requête
        req.user = {
            userId: user.id,
            email: user.email,
            role: user.role
        };
        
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
 * Extraire le token depuis Bearer ou Cookie
 */
function extractToken(req: Request): string | null {
    // 1. Bearer token (Authorization header)
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
        return authHeader.substring(7);
    }
    
    // 2. Cookie
    if (req.cookies.accessToken) {
        return req.cookies.accessToken;
    }
    
    return null;
}

/**
 * Middleware d'authentification optionnelle
 */
export async function optionalAuth(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const token = extractToken(req);
        if (token) {
            const payload = verifyToken(token);
            req.user = payload;
        }
    } catch (error) {
        // Ignorer les erreurs, l'auth est optionnelle
    }
    next();
}
```

---

## 14.2 Sécurité REST : Best practices

### 14.2.1 Validation des entrées par endpoint

```typescript
// validators/post.validator.ts
import { z } from 'zod';

export const createPostSchema = z.object({
    title: z
        .string()
        .min(3, 'Title must be at least 3 characters')
        .max(200, 'Title too long'),
    
    content: z
        .string()
        .min(10, 'Content must be at least 10 characters')
        .max(10000, 'Content too long'),
    
    published: z.boolean().optional().default(false),
    
    tags: z
        .array(z.string())
        .max(10, 'Maximum 10 tags')
        .optional()
});

export const updatePostSchema = createPostSchema.partial();

// Utilisation
router.post(
    '/posts',
    authenticate,
    validate(createPostSchema),
    postController.create
);
```

### 14.2.2 Rate limiting granulaire

```typescript
// middleware/rateLimiter.ts
import rateLimit from 'express-rate-limit';

/**
 * Rate limiting par endpoint et par utilisateur
 */
export function createEndpointLimiter(options: {
    windowMs: number;
    max: number;
    skipAuthenticated?: boolean;
}) {
    return rateLimit({
        windowMs: options.windowMs,
        max: options.max,
        standardHeaders: true,
        
        // Clé personnalisée : IP + userId
        keyGenerator: (req) => {
            const userId = req.user?.userId;
            const ip = req.ip || 'unknown';
            
            return userId ? `user:${userId}` : `ip:${ip}`;
        },
        
        // Skip pour les utilisateurs authentifiés si demandé
        skip: (req) => {
            return options.skipAuthenticated && !!req.user;
        },
        
        handler: (req, res) => {
            res.status(429).json({
                error: 'Too many requests',
                retryAfter: req.rateLimit.resetTime
            });
        }
    });
}

// Utilisation : limites différentes par endpoint
router.post('/posts',
    authenticate,
    createEndpointLimiter({
        windowMs: 60 * 60 * 1000,  // 1 heure
        max: 10  // 10 posts par heure max
    }),
    postController.create
);

router.get('/posts',
    createEndpointLimiter({
        windowMs: 60 * 1000,  // 1 minute
        max: 100,  // 100 requêtes/minute
        skipAuthenticated: true  // Pas de limite pour auth
    }),
    postController.list
);
```

### 14.2.3 Filtrage de sortie (éviter les fuites de données)

```typescript
// utils/serialize.ts
/**
 * Serializer pour ne retourner que les champs autorisés
 */
export function serializeUser(user: any, includePrivate = false) {
    const publicFields = {
        id: user.id,
        name: user.name,
        avatar: user.avatar,
        createdAt: user.createdAt
    };
    
    if (includePrivate) {
        return {
            ...publicFields,
            email: user.email,
            role: user.role,
            twoFactorEnabled: user.twoFactorEnabled
        };
    }
    
    return publicFields;
}

// Controller
export const userController = {
    async getProfile(req: Request, res: Response) {
        const userId = req.params.id;
        const currentUserId = req.user?.userId;
        
        const user = await prisma.user.findUnique({ where: { id: userId } });
        
        // Si c'est son propre profil, retourner toutes les infos
        const isOwnProfile = userId === currentUserId;
        const serialized = serializeUser(user, isOwnProfile);
        
        res.json({ user: serialized });
    }
};
```

### 14.2.4 Audit logging

```typescript
// middleware/auditLog.ts
export function auditLog(action: string) {
    return async (req: Request, res: Response, next: NextFunction) => {
        const startTime = Date.now();
        
        // Capturer la réponse
        const originalSend = res.json;
        res.json = function (data) {
            const duration = Date.now() - startTime;
            
            // Logger l'action
            prisma.auditLog.create({
                data: {
                    userId: req.user?.userId,
                    action,
                    resource: req.originalUrl,
                    method: req.method,
                    ipAddress: req.ip || 'unknown',
                    userAgent: req.get('user-agent') || 'unknown',
                    statusCode: res.statusCode,
                    duration,
                    metadata: {
                        params: req.params,
                        query: req.query
                    }
                }
            }).catch(console.error);  // Async, non-bloquant
            
            return originalSend.call(this, data);
        };
        
        next();
    };
}

// Utilisation
router.delete('/posts/:id',
    authenticate,
    requirePermission('delete:post'),
    auditLog('DELETE_POST'),
    postController.delete
);
```

---

## 14.3 Sécurité GraphQL

### 14.3.1 Défis spécifiques à GraphQL

**Problème : Query depth attack**

```graphql
# Attaque : requête imbriquée profonde
query {
  user(id: "123") {
    posts {
      author {
        posts {
          author {
            posts {
              # ... 100 niveaux de profondeur
            }
          }
        }
      }
    }
  }
}
```

**Solution : Limiter la profondeur**

```typescript
// server.ts
import { ApolloServer } from '@apollo/server';
import depthLimit from 'graphql-depth-limit';

const server = new ApolloServer({
    typeDefs,
    resolvers,
    validationRules: [
        depthLimit(5)  // ⭐ Maximum 5 niveaux de profondeur
    ]
});
```

### 14.3.2 Query complexity

**Problème : Requêtes trop coûteuses**

```graphql
# Attaque : requête massive
query {
  users(first: 10000) {  # 10k users
    posts(first: 1000) {  # × 1000 posts chacun
      comments(first: 100) {  # × 100 comments chacun
        # = 1 milliard de résultats !
      }
    }
  }
}
```

**Solution : Calculer et limiter la complexité**

```typescript
import { createComplexityLimitRule } from 'graphql-validation-complexity';

const server = new ApolloServer({
    typeDefs,
    resolvers,
    validationRules: [
        createComplexityLimitRule(1000, {
            // Coût par champ
            scalarCost: 1,
            objectCost: 10,
            listFactor: 10
        })
    ]
});
```

### 14.3.3 Authentification GraphQL

```typescript
// context.ts
import { Request } from 'express';
import { verifyToken } from './utils/jwt';

export interface Context {
    user: { userId: string; email: string; role: string } | null;
    prisma: PrismaClient;
}

export async function createContext({ req }: { req: Request }): Promise<Context> {
    // Extraire et vérifier le token
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    let user = null;
    if (token) {
        try {
            user = verifyToken(token);
        } catch (error) {
            // Token invalide, user reste null
        }
    }
    
    return {
        user,
        prisma
    };
}

// Resolvers avec auth
const resolvers = {
    Query: {
        me: async (_, __, context: Context) => {
            if (!context.user) {
                throw new GraphQLError('Not authenticated', {
                    extensions: { code: 'UNAUTHENTICATED' }
                });
            }
            
            return prisma.user.findUnique({
                where: { id: context.user.userId }
            });
        }
    },
    
    Mutation: {
        createPost: async (_, { input }, context: Context) => {
            if (!context.user) {
                throw new GraphQLError('Not authenticated');
            }
            
            // Vérifier les permissions
            if (!hasPermission(context.user, 'create:post')) {
                throw new GraphQLError('Insufficient permissions', {
                    extensions: { code: 'FORBIDDEN' }
                });
            }
            
            return prisma.post.create({
                data: {
                    ...input,
                    authorId: context.user.userId
                }
            });
        }
    }
};
```

---

## 14.4 Tests automatisés de sécurité

### 14.4.1 Tests d'authentification

```typescript
// tests/auth.test.ts
import request from 'supertest';
import app from '../app';

describe('Authentication', () => {
    test('Protected route without token returns 401', async () => {
        const response = await request(app)
            .get('/api/profile')
            .expect(401);
        
        expect(response.body.error).toBe('Authentication required');
    });
    
    test('Protected route with invalid token returns 401', async () => {
        const response = await request(app)
            .get('/api/profile')
            .set('Authorization', 'Bearer invalid_token')
            .expect(401);
        
        expect(response.body.code).toBe('INVALID_TOKEN');
    });
    
    test('Protected route with valid token returns 200', async () => {
        const token = await generateTestToken({ userId: 'test-123' });
        
        const response = await request(app)
            .get('/api/profile')
            .set('Authorization', `Bearer ${token}`)
            .expect(200);
        
        expect(response.body.user).toBeDefined();
    });
});
```

### 14.4.2 Tests d'autorisation (RBAC)

```typescript
describe('Authorization', () => {
    test('Admin can delete any post', async () => {
        const adminToken = await generateTestToken({
            userId: 'admin-1',
            role: 'ADMIN'
        });
        
        await request(app)
            .delete('/api/posts/123')
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200);
    });
    
    test('User cannot delete others posts', async () => {
        const userToken = await generateTestToken({
            userId: 'user-1',
            role: 'USER'
        });
        
        await request(app)
            .delete('/api/posts/123')
            .set('Authorization', `Bearer ${userToken}`)
            .expect(403);
    });
});
```

### 14.4.3 Tests de rate limiting

```typescript
describe('Rate Limiting', () => {
    test('Rate limit blocks after max requests', async () => {
        const token = await generateTestToken({ userId: 'test-123' });
        
        // Faire 10 requêtes (la limite)
        for (let i = 0; i < 10; i++) {
            await request(app)
                .post('/api/posts')
                .set('Authorization', `Bearer ${token}`)
                .send({ title: 'Test', content: 'Test' })
                .expect(201);
        }
        
        // La 11ème doit être bloquée
        await request(app)
            .post('/api/posts')
            .set('Authorization', `Bearer ${token}`)
            .send({ title: 'Test', content: 'Test' })
            .expect(429);
    });
});
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Middleware d'auth** modulaire et réutilisable
2. **Validation stricte** des entrées par endpoint
3. **Rate limiting** granulaire par utilisateur/endpoint
4. **Filtrage de sortie** pour éviter les fuites de données
5. **GraphQL** : Limiter depth et complexity
6. **Audit logging** pour traçabilité
7. **Tests automatisés** de sécurité obligatoires

---

## 🎯 Quiz du chapitre

**Question 1 :** Pourquoi GraphQL nécessite-t-il des protections spécifiques ?

<details>
<summary>Voir la réponse</summary>

GraphQL permet au client de construire des requêtes complexes et profondément imbriquées, ce qui peut surcharger le serveur (query depth attack, complexity attack). Il faut limiter la profondeur et la complexité.
</details>

**Question 2 :** Quelle est la différence entre rate limiting par IP et par utilisateur ?

<details>
<summary>Voir la réponse</summary>

- **Par IP** : Protège contre les attaques anonymes mais peut bloquer plusieurs utilisateurs derrière un même proxy/NAT
- **Par utilisateur** : Plus précis, permet des limites personnalisées par compte, mais nécessite l'authentification
</details>

---

**Prochaine étape :** [Partie IV - Frontend et expérience utilisateur](../partie-4-frontend-experience-utilisateur/chapitre-15-interface-login-react.md)

