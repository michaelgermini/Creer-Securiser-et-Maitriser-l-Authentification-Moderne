# Chapitre 7 : API de déconnexion et rafraîchissement de token

## 📋 Dans ce chapitre

- Déconnexion sécurisée
- Rafraîchissement de tokens (Access + Refresh)
- Rotation des refresh tokens
- Révocation et invalidation
- Protection anti-rejeu
- Gestion de sessions multiples

---

## 7.1 Déconnexion sécurisée

### 7.1.1 Implémentation simple

```typescript
// controllers/auth.controller.ts
export const authController = {
    async logout(req: Request, res: Response) {
        try {
            const refreshToken = req.cookies.refreshToken;
            
            // 1. Révoquer le refresh token en base
            if (refreshToken) {
                await prisma.refreshToken.updateMany({
                    where: { token: refreshToken },
                    data: { revokedAt: new Date() }
                });
            }
            
            // 2. Supprimer les cookies
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            // 3. (Optionnel) Logger la déconnexion
            if (req.user) {
                await prisma.loginLog.create({
                    data: {
                        userId: req.user.userId,
                        ipAddress: req.ip || 'unknown',
                        userAgent: req.get('user-agent') || 'unknown',
                        success: true,
                        failureReason: 'Logout'
                    }
                });
            }
            
            res.json({ message: 'Logout successful' });
        } catch (error) {
            console.error('Logout error:', error);
            
            // Supprimer les cookies même en cas d'erreur
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            res.status(500).json({ error: 'Logout failed' });
        }
    }
};
```

### 7.1.2 Déconnexion de tous les appareils

```typescript
// Déconnecter l'utilisateur de tous ses appareils
export const authController = {
    async logoutAll(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            
            // Révoquer tous les refresh tokens de l'utilisateur
            await prisma.refreshToken.updateMany({
                where: { 
                    userId,
                    revokedAt: null  // Seulement ceux non révoqués
                },
                data: { revokedAt: new Date() }
            });
            
            // Supprimer les cookies
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            res.json({ 
                message: 'Logged out from all devices successfully' 
            });
        } catch (error) {
            console.error('Logout all error:', error);
            res.status(500).json({ error: 'Logout failed' });
        }
    }
};
```

---

## 7.2 Rafraîchissement des access tokens

### 7.2.1 Pourquoi rafraîchir ?

```
Timeline d'une session utilisateur :

T0      T15min       T30min       T7jours
│         │            │             │
├─────────┼────────────┼─────────────┤
│         │            │             │
Access    Expire       Refresh       Refresh token
Token     ↓            nouveau       expire
généré    Utiliser     access        ↓
          refresh      token         Re-login
          token                      nécessaire
```

**Avantages :**
- Access token court → Fenêtre d'exploitation limitée si volé
- Refresh token long → UX fluide (pas de re-login constant)
- Refresh token révocable → Sécurité (déconnexion forcée possible)

### 7.2.2 Implémentation du refresh endpoint

```typescript
// controllers/auth.controller.ts
export const authController = {
    async refreshToken(req: Request, res: Response) {
        try {
            const refreshToken = req.cookies.refreshToken;
            
            // 1. Vérifier que le refresh token est présent
            if (!refreshToken) {
                return res.status(401).json({ 
                    error: 'Refresh token required',
                    code: 'NO_REFRESH_TOKEN'
                });
            }
            
            // 2. Vérifier le refresh token en base
            const tokenData = await prisma.refreshToken.findUnique({
                where: { token: refreshToken },
                include: { 
                    user: {
                        select: {
                            id: true,
                            email: true,
                            role: true,
                            isActive: true,
                            isBanned: true
                        }
                    }
                }
            });
            
            // 3. Vérifications de validité
            if (!tokenData) {
                return res.status(401).json({ 
                    error: 'Invalid refresh token',
                    code: 'INVALID_REFRESH_TOKEN'
                });
            }
            
            if (tokenData.revokedAt) {
                // Token révoqué : possibilité d'attaque par rejeu !
                await this.handleTokenReuse(tokenData.userId);
                
                return res.status(401).json({ 
                    error: 'Refresh token has been revoked',
                    code: 'TOKEN_REVOKED'
                });
            }
            
            if (tokenData.expiresAt < new Date()) {
                return res.status(401).json({ 
                    error: 'Refresh token expired',
                    code: 'TOKEN_EXPIRED'
                });
            }
            
            // 4. Vérifier le statut de l'utilisateur
            if (!tokenData.user.isActive || tokenData.user.isBanned) {
                await prisma.refreshToken.update({
                    where: { id: tokenData.id },
                    data: { revokedAt: new Date() }
                });
                
                return res.status(403).json({ 
                    error: 'Account suspended',
                    code: 'ACCOUNT_SUSPENDED'
                });
            }
            
            // 5. (Optionnel) Rotation du refresh token
            if (process.env.REFRESH_TOKEN_ROTATION === 'true') {
                // Révoquer l'ancien
                await prisma.refreshToken.update({
                    where: { id: tokenData.id },
                    data: { revokedAt: new Date() }
                });
                
                // Créer un nouveau
                const newRefreshToken = await generateRefreshToken(tokenData.user.id);
                
                res.cookie('refreshToken', newRefreshToken, {
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                    sameSite: 'strict',
                    maxAge: 30 * 24 * 60 * 60 * 1000,
                    path: '/api/auth/refresh'
                });
            }
            
            // 6. Générer un nouveau access token
            const newAccessToken = generateToken({
                userId: tokenData.user.id,
                email: tokenData.user.email,
                role: tokenData.user.role
            }, '15m');
            
            // 7. Mettre à jour le cookie
            res.cookie('accessToken', newAccessToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 15 * 60 * 1000
            });
            
            res.json({ 
                message: 'Token refreshed successfully' 
            });
        } catch (error) {
            console.error('Refresh token error:', error);
            
            // En cas d'erreur, supprimer tous les cookies
            res.clearCookie('accessToken');
            res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
            
            res.status(401).json({ 
                error: 'Token refresh failed',
                code: 'REFRESH_FAILED'
            });
        }
    },
    
    /**
     * Gérer une réutilisation de token (attaque possible)
     */
    async handleTokenReuse(userId: string): Promise<void> {
        console.error(`⚠️ Token reuse detected for user ${userId}`);
        
        // Révoquer TOUS les refresh tokens de l'utilisateur
        await prisma.refreshToken.updateMany({
            where: { 
                userId,
                revokedAt: null 
            },
            data: { revokedAt: new Date() }
        });
        
        // Envoyer un email d'alerte
        // await emailService.sendSecurityAlert(userId);
    }
};
```

---

## 7.3 Rotation des refresh tokens

### 7.3.1 Qu'est-ce que la rotation ?

```
Sans rotation (risque de réutilisation) :
┌──────────────────────────────────────┐
│ Refresh Token A                       │
│ Valide pendant 30 jours               │
│ Si volé → utilisable pendant 30 jours │
└──────────────────────────────────────┘

Avec rotation (sécurité renforcée) :
┌──────────┐   ┌──────────┐   ┌──────────┐
│ Token A  │ → │ Token B  │ → │ Token C  │
│ Révoqué  │   │ Révoqué  │   │ Actif    │
└──────────┘   └──────────┘   └──────────┘
     ↓              ↓              ↓
Si Token A réutilisé → ALERTE → Révoquer tous les tokens
```

### 7.3.2 Implémentation avec détection de rejeu

```typescript
// services/token.service.ts
export const tokenService = {
    /**
     * Rafraîchir avec rotation automatique
     */
    async refreshWithRotation(oldRefreshToken: string) {
        const tokenData = await prisma.refreshToken.findUnique({
            where: { token: oldRefreshToken },
            include: { user: true }
        });
        
        if (!tokenData) {
            throw new Error('Invalid refresh token');
        }
        
        // Détecter la réutilisation
        if (tokenData.revokedAt) {
            // Token déjà utilisé → Attaque possible
            console.error(`⚠️ Token reuse attempt: ${tokenData.userId}`);
            
            // Révoquer toute la famille de tokens
            await this.revokeTokenFamily(tokenData.id);
            
            throw new Error('Token reuse detected. All sessions have been revoked.');
        }
        
        // Vérifier l'expiration
        if (tokenData.expiresAt < new Date()) {
            throw new Error('Refresh token expired');
        }
        
        // Transaction : révoquer l'ancien et créer le nouveau
        const result = await prisma.$transaction(async (tx) => {
            // 1. Révoquer l'ancien token
            await tx.refreshToken.update({
                where: { id: tokenData.id },
                data: { revokedAt: new Date() }
            });
            
            // 2. Créer le nouveau token (avec lien de famille)
            const newToken = crypto.randomBytes(40).toString('hex');
            
            const newRefreshToken = await tx.refreshToken.create({
                data: {
                    token: newToken,
                    userId: tokenData.user.id,
                    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
                    // Lien de parenté pour la détection de rejeu
                    parentId: tokenData.id
                }
            });
            
            // 3. Générer un nouveau access token
            const accessToken = generateToken({
                userId: tokenData.user.id,
                email: tokenData.user.email,
                role: tokenData.user.role
            });
            
            return {
                accessToken,
                refreshToken: newToken,
                user: tokenData.user
            };
        });
        
        return result;
    },
    
    /**
     * Révoquer toute la famille de tokens (en cas d'attaque)
     */
    async revokeTokenFamily(tokenId: string): Promise<void> {
        // Trouver la racine de la famille
        const token = await prisma.refreshToken.findUnique({
            where: { id: tokenId }
        });
        
        if (!token) return;
        
        // Révoquer tous les tokens descendants
        await prisma.refreshToken.updateMany({
            where: {
                OR: [
                    { id: tokenId },
                    { parentId: tokenId }
                ]
            },
            data: { revokedAt: new Date() }
        });
    }
};
```

### 7.3.3 Schéma Prisma avec parenté

```prisma
model RefreshToken {
  id        String    @id @default(uuid())
  token     String    @unique
  userId    String    @map("user_id")
  expiresAt DateTime  @map("expires_at")
  createdAt DateTime  @default(now()) @map("created_at")
  revokedAt DateTime? @map("revoked_at")
  
  // Lien de parenté pour la rotation
  parentId  String?   @map("parent_id")
  parent    RefreshToken? @relation("TokenFamily", fields: [parentId], references: [id])
  children  RefreshToken[] @relation("TokenFamily")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([expiresAt])
  @@index([parentId])
  @@map("refresh_tokens")
}
```

---

## 7.4 Gestion de sessions multiples

### 7.4.1 Afficher les sessions actives

```typescript
// controllers/user.controller.ts
export const userController = {
    async getSessions(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            
            // Récupérer tous les refresh tokens actifs
            const sessions = await prisma.refreshToken.findMany({
                where: {
                    userId,
                    revokedAt: null,
                    expiresAt: { gt: new Date() }
                },
                select: {
                    id: true,
                    createdAt: true,
                    expiresAt: true,
                    // Extraire des infos depuis le user agent (à stocker lors du login)
                },
                orderBy: { createdAt: 'desc' }
            });
            
            res.json({ sessions });
        } catch (error) {
            res.status(500).json({ error: 'Failed to fetch sessions' });
        }
    },
    
    async revokeSession(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            const { sessionId } = req.params;
            
            // Vérifier que la session appartient à l'utilisateur
            const session = await prisma.refreshToken.findFirst({
                where: {
                    id: sessionId,
                    userId
                }
            });
            
            if (!session) {
                return res.status(404).json({ error: 'Session not found' });
            }
            
            // Révoquer la session
            await prisma.refreshToken.update({
                where: { id: sessionId },
                data: { revokedAt: new Date() }
            });
            
            res.json({ message: 'Session revoked successfully' });
        } catch (error) {
            res.status(500).json({ error: 'Failed to revoke session' });
        }
    }
};
```

### 7.4.2 Enrichir les tokens avec métadonnées

```prisma
model RefreshToken {
  id        String    @id @default(uuid())
  token     String    @unique
  userId    String    @map("user_id")
  
  // Métadonnées pour identifier la session
  ipAddress String?   @map("ip_address")
  userAgent String?   @map("user_agent")
  device    String?   // "Chrome on Windows", "Safari on iPhone"
  location  String?   // "Paris, France" (via IP geolocation)
  
  expiresAt DateTime  @map("expires_at")
  createdAt DateTime  @default(now()) @map("created_at")
  revokedAt DateTime? @map("revoked_at")
  lastUsedAt DateTime? @map("last_used_at")  // Mis à jour lors du refresh
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("refresh_tokens")
}
```

```typescript
// Créer un refresh token enrichi
export async function generateEnrichedRefreshToken(
    userId: string,
    req: Request
): Promise<string> {
    const token = crypto.randomBytes(40).toString('hex');
    const userAgent = req.get('user-agent') || 'unknown';
    const ipAddress = req.ip || 'unknown';
    
    // Parser le user agent pour extraire device/browser
    const device = parseUserAgent(userAgent);  // Ex: "Chrome on Windows"
    
    // (Optionnel) Géolocalisation de l'IP
    const location = await getLocationFromIP(ipAddress);  // Ex: "Paris, France"
    
    await prisma.refreshToken.create({
        data: {
            token,
            userId,
            ipAddress,
            userAgent,
            device,
            location,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
    });
    
    return token;
}
```

---

## 7.5 Nettoyage des tokens expirés

### 7.5.1 Tâche planifiée (Cron)

```typescript
// jobs/cleanupTokens.ts
import { CronJob } from 'cron';
import { prisma } from '../config/database';

/**
 * Nettoyer les tokens expirés tous les jours à 3h du matin
 */
export const cleanupTokensJob = new CronJob(
    '0 3 * * *',  // Cron expression: tous les jours à 3h
    async () => {
        console.log('🧹 Starting token cleanup...');
        
        try {
            // Supprimer les refresh tokens expirés depuis plus de 7 jours
            const result = await prisma.refreshToken.deleteMany({
                where: {
                    expiresAt: {
                        lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
                    }
                }
            });
            
            console.log(`✅ Cleaned up ${result.count} expired tokens`);
        } catch (error) {
            console.error('❌ Token cleanup failed:', error);
        }
    },
    null,  // onComplete
    true,  // start
    'Europe/Paris'  // timezone
);
```

```typescript
// app.ts
import { cleanupTokensJob } from './jobs/cleanupTokens';

// Démarrer les jobs
cleanupTokensJob.start();
```

### 7.5.2 Endpoint manuel de nettoyage (admin)

```typescript
// routes/admin.routes.ts
router.post(
    '/cleanup-tokens',
    authMiddleware,
    requireRole('ADMIN'),
    async (req: Request, res: Response) => {
        const result = await prisma.refreshToken.deleteMany({
            where: {
                OR: [
                    { expiresAt: { lt: new Date() } },
                    { revokedAt: { not: null } }
                ]
            }
        });
        
        res.json({ 
            message: `Cleaned up ${result.count} tokens` 
        });
    }
);
```

---

## 7.6 Frontend : gestion automatique du refresh

### 7.6.1 Intercepteur Axios

```typescript
// utils/axiosConfig.ts
import axios from 'axios';

const api = axios.create({
    baseURL: '/api',
    withCredentials: true  // Important pour les cookies
});

let isRefreshing = false;
let refreshSubscribers: ((token: string) => void)[] = [];

// Callback quand le refresh est terminé
function onRefreshed(token: string) {
    refreshSubscribers.forEach(callback => callback(token));
    refreshSubscribers = [];
}

// Ajouter un abonné qui attend le refresh
function subscribeTokenRefresh(callback: (token: string) => void) {
    refreshSubscribers.push(callback);
}

// Intercepteur de réponse
api.interceptors.response.use(
    response => response,
    async error => {
        const originalRequest = error.config;
        
        // Si 401 et pas déjà retried
        if (error.response?.status === 401 && !originalRequest._retry) {
            if (error.response?.data?.code === 'TOKEN_EXPIRED') {
                originalRequest._retry = true;
                
                if (!isRefreshing) {
                    isRefreshing = true;
                    
                    try {
                        // Appeler le endpoint de refresh
                        await axios.post('/api/auth/refresh', {}, {
                            withCredentials: true
                        });
                        
                        isRefreshing = false;
                        onRefreshed('refreshed');
                        
                        // Retry la requête originale
                        return api(originalRequest);
                    } catch (refreshError) {
                        isRefreshing = false;
                        
                        // Refresh a échoué → Rediriger vers login
                        window.location.href = '/login';
                        return Promise.reject(refreshError);
                    }
                } else {
                    // Un refresh est déjà en cours, attendre
                    return new Promise(resolve => {
                        subscribeTokenRefresh(() => {
                            resolve(api(originalRequest));
                        });
                    });
                }
            }
        }
        
        return Promise.reject(error);
    }
);

export default api;
```

### 7.6.2 Hook React avec refresh automatique

```typescript
// hooks/useAuth.ts
import { useEffect, useState } from 'react';
import api from '../utils/axiosConfig';

export function useAuth() {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    
    useEffect(() => {
        checkAuth();
        
        // Refresh proactif toutes les 14 minutes (avant expiration)
        const interval = setInterval(() => {
            refreshToken();
        }, 14 * 60 * 1000);
        
        return () => clearInterval(interval);
    }, []);
    
    async function checkAuth() {
        try {
            const response = await api.get('/auth/me');
            setUser(response.data.user);
        } catch {
            setUser(null);
        } finally {
            setLoading(false);
        }
    }
    
    async function refreshToken() {
        try {
            await api.post('/auth/refresh');
            console.log('Token refreshed proactively');
        } catch {
            console.log('Token refresh failed');
        }
    }
    
    return { user, loading };
}
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Déconnexion** = Révoquer refresh token + Supprimer cookies
2. **Refresh endpoint** vérifie : validité, révocation, expiration, statut user
3. **Rotation des tokens** améliore la sécurité (nouveau token à chaque refresh)
4. **Détection de rejeu** : Si token révoqué utilisé → Révoquer tous les tokens
5. **Sessions multiples** : Stocker métadonnées (device, location, IP)
6. **Nettoyage automatique** des tokens expirés (cron job)
7. **Frontend** : Intercepteur pour refresh automatique et transparent

---

## 🎯 Quiz du chapitre

**Question 1 :** Qu'est-ce que la rotation des refresh tokens ?

<details>
<summary>Voir la réponse</summary>

À chaque utilisation d'un refresh token pour obtenir un nouveau access token, l'ancien refresh token est révoqué et un nouveau est généré. Cela limite la durée de validité effective et permet de détecter les attaques par rejeu.
</details>

**Question 2 :** Pourquoi détecter la réutilisation de tokens ?

<details>
<summary>Voir la réponse</summary>

Si un token révoqué est réutilisé, c'est signe qu'un attaquant a volé un token. On doit alors révoquer tous les tokens de l'utilisateur pour forcer une nouvelle authentification.
</details>

---

**Prochaine étape :** [Chapitre 8 - Gestion des rôles et permissions](./chapitre-8-roles-permissions.md)

