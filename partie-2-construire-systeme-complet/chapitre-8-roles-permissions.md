# Chapitre 8 : Gestion des rôles et permissions

## 📋 Dans ce chapitre

- Différence entre rôles et permissions
- Modèles RBAC, ABAC et ACL
- Implémentation de rôles hiérarchiques
- Permissions granulaires et dynamiques
- Middleware d'autorisation
- Bonnes pratiques

---

## 8.1 Concepts fondamentaux

### 8.1.1 Rôles vs Permissions

```
┌──────────────────────────────────────────────────────┐
│                      RÔLE                            │
│  (Groupe de permissions - "Qu'est-ce que tu es ?")  │
│                                                      │
│  USER, ADMIN, MODERATOR, SUPER_ADMIN                │
└──────────────┬───────────────────────────────────────┘
               │
               │ contient
               ▼
┌──────────────────────────────────────────────────────┐
│                  PERMISSIONS                         │
│  (Actions spécifiques - "Que peux-tu faire ?")      │
│                                                      │
│  read:posts, write:posts, delete:users, etc.        │
└──────────────────────────────────────────────────────┘
```

**Exemple :**

```typescript
const roles = {
    USER: ['read:own-profile', 'write:own-profile', 'read:posts'],
    MODERATOR: ['read:all-profiles', 'delete:posts', 'ban:users'],
    ADMIN: ['*'],  // Toutes les permissions
};
```

### 8.1.2 Modèles de contrôle d'accès

#### RBAC (Role-Based Access Control)

**Le plus simple et répandu.**

```
User → Role → Permissions
```

```typescript
// Exemple RBAC simple
if (user.role === 'ADMIN') {
    // Autoriser l'action
}
```

#### ABAC (Attribute-Based Access Control)

**Basé sur des attributs contextuels.**

```
Décision = f(Attributs User, Attributs Ressource, Environnement)
```

```typescript
// Exemple ABAC
if (
    user.role === 'MODERATOR' &&
    post.reportCount > 5 &&
    currentTime.isBusinessHours()
) {
    // Autoriser la suppression
}
```

#### ACL (Access Control List)

**Liste explicite par ressource.**

```
Ressource → Liste des utilisateurs autorisés
```

```typescript
// Exemple ACL
const document = {
    id: '123',
    owner: 'user-1',
    sharedWith: ['user-2', 'user-3'],
    permissions: {
        'user-2': ['read'],
        'user-3': ['read', 'write']
    }
};
```

---

## 8.2 Implémentation RBAC

### 8.2.1 Schéma Prisma avec rôles

```prisma
model User {
  id          String   @id @default(uuid())
  email       String   @unique
  name        String
  passwordHash String  @map("password_hash")
  
  // Rôle principal
  role        Role     @default(USER)
  
  // Permissions supplémentaires (overrides)
  permissions String[] @default([])
  
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")

  @@map("users")
}

enum Role {
  USER
  MODERATOR
  ADMIN
  SUPER_ADMIN
}
```

### 8.2.2 Définition des permissions par rôle

```typescript
// config/permissions.ts
export const PERMISSIONS = {
    // Posts
    READ_POST: 'read:post',
    CREATE_POST: 'create:post',
    UPDATE_OWN_POST: 'update:own-post',
    UPDATE_ANY_POST: 'update:any-post',
    DELETE_OWN_POST: 'delete:own-post',
    DELETE_ANY_POST: 'delete:any-post',
    
    // Users
    READ_USER: 'read:user',
    READ_ALL_USERS: 'read:all-users',
    UPDATE_USER: 'update:user',
    DELETE_USER: 'delete:user',
    BAN_USER: 'ban:user',
    
    // Admin
    VIEW_LOGS: 'view:logs',
    MANAGE_ROLES: 'manage:roles',
    SYSTEM_SETTINGS: 'system:settings',
};

export const ROLE_PERMISSIONS = {
    USER: [
        PERMISSIONS.READ_POST,
        PERMISSIONS.CREATE_POST,
        PERMISSIONS.UPDATE_OWN_POST,
        PERMISSIONS.DELETE_OWN_POST,
        PERMISSIONS.READ_USER,
        PERMISSIONS.UPDATE_USER,  // Son propre profil
    ],
    
    MODERATOR: [
        ...ROLE_PERMISSIONS.USER,
        PERMISSIONS.DELETE_ANY_POST,
        PERMISSIONS.READ_ALL_USERS,
        PERMISSIONS.BAN_USER,
    ],
    
    ADMIN: [
        ...ROLE_PERMISSIONS.MODERATOR,
        PERMISSIONS.UPDATE_ANY_POST,
        PERMISSIONS.DELETE_USER,
        PERMISSIONS.VIEW_LOGS,
        PERMISSIONS.MANAGE_ROLES,
    ],
    
    SUPER_ADMIN: [
        '*'  // Toutes les permissions
    ]
} as const;
```

### 8.2.3 Service de permissions

```typescript
// services/permission.service.ts
import { Role } from '@prisma/client';
import { ROLE_PERMISSIONS, PERMISSIONS } from '../config/permissions';

export class PermissionService {
    /**
     * Vérifier si un utilisateur a une permission
     */
    static hasPermission(
        userRole: Role,
        userPermissions: string[],
        requiredPermission: string
    ): boolean {
        // Super admin a toutes les permissions
        if (userRole === 'SUPER_ADMIN') {
            return true;
        }
        
        // Vérifier les permissions du rôle
        const rolePermissions = ROLE_PERMISSIONS[userRole] || [];
        if (rolePermissions.includes('*') || rolePermissions.includes(requiredPermission)) {
            return true;
        }
        
        // Vérifier les permissions supplémentaires de l'utilisateur
        if (userPermissions.includes(requiredPermission)) {
            return true;
        }
        
        return false;
    }
    
    /**
     * Vérifier plusieurs permissions (AND)
     */
    static hasAllPermissions(
        userRole: Role,
        userPermissions: string[],
        requiredPermissions: string[]
    ): boolean {
        return requiredPermissions.every(perm =>
            this.hasPermission(userRole, userPermissions, perm)
        );
    }
    
    /**
     * Vérifier plusieurs permissions (OR)
     */
    static hasAnyPermission(
        userRole: Role,
        userPermissions: string[],
        requiredPermissions: string[]
    ): boolean {
        return requiredPermissions.some(perm =>
            this.hasPermission(userRole, userPermissions, perm)
        );
    }
    
    /**
     * Récupérer toutes les permissions d'un utilisateur
     */
    static getUserPermissions(userRole: Role, userPermissions: string[]): string[] {
        if (userRole === 'SUPER_ADMIN') {
            return Object.values(PERMISSIONS);
        }
        
        const rolePermissions = ROLE_PERMISSIONS[userRole] || [];
        return [...new Set([...rolePermissions, ...userPermissions])];
    }
}
```

### 8.2.4 Middleware d'autorisation

```typescript
// middleware/authorize.ts
import { Request, Response, NextFunction } from 'express';
import { PermissionService } from '../services/permission.service';

/**
 * Middleware pour vérifier les permissions
 */
export function requirePermission(...permissions: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        
        const { role, permissions: userPermissions } = req.user as any;
        
        // Vérifier les permissions
        const hasPermission = PermissionService.hasAllPermissions(
            role,
            userPermissions || [],
            permissions
        );
        
        if (!hasPermission) {
            return res.status(403).json({
                error: 'Insufficient permissions',
                required: permissions,
                current: PermissionService.getUserPermissions(role, userPermissions || [])
            });
        }
        
        next();
    };
}

/**
 * Middleware pour vérifier au moins une permission (OR)
 */
export function requireAnyPermission(...permissions: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        
        const { role, permissions: userPermissions } = req.user as any;
        
        const hasPermission = PermissionService.hasAnyPermission(
            role,
            userPermissions || [],
            permissions
        );
        
        if (!hasPermission) {
            return res.status(403).json({
                error: 'Insufficient permissions',
                required: `One of: ${permissions.join(', ')}`
            });
        }
        
        next();
    };
}

/**
 * Middleware pour vérifier un rôle spécifique
 */
export function requireRole(...roles: string[]) {
    return (req: Request, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Not authenticated' });
        }
        
        const { role } = req.user as any;
        
        if (!roles.includes(role)) {
            return res.status(403).json({
                error: 'Insufficient role',
                required: roles,
                current: role
            });
        }
        
        next();
    };
}
```

### 8.2.5 Utilisation dans les routes

```typescript
// routes/posts.routes.ts
import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { requirePermission, requireRole } from '../middleware/authorize';
import { PERMISSIONS } from '../config/permissions';
import { postController } from '../controllers/post.controller';

const router = express.Router();

// Lire les posts (public)
router.get('/', postController.list);

// Créer un post (nécessite permission)
router.post(
    '/',
    authMiddleware,
    requirePermission(PERMISSIONS.CREATE_POST),
    postController.create
);

// Modifier son propre post
router.put(
    '/:id',
    authMiddleware,
    requirePermission(PERMISSIONS.UPDATE_OWN_POST),
    postController.update
);

// Supprimer n'importe quel post (modérateur ou admin)
router.delete(
    '/:id',
    authMiddleware,
    requirePermission(PERMISSIONS.DELETE_ANY_POST),
    postController.delete
);

export default router;
```

---

## 8.3 Permissions granulaires et ownership

### 8.3.1 Vérifier la propriété d'une ressource

```typescript
// middleware/checkOwnership.ts
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';

/**
 * Middleware pour vérifier la propriété d'une ressource
 */
export function checkPostOwnership(
    req: Request,
    res: Response,
    next: NextFunction
) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const postId = req.params.id;
            const userId = req.user!.userId;
            
            const post = await prisma.post.findUnique({
                where: { id: postId }
            });
            
            if (!post) {
                return res.status(404).json({ error: 'Post not found' });
            }
            
            if (post.authorId !== userId) {
                // Vérifier si l'utilisateur a la permission de modifier n'importe quel post
                const { role, permissions } = req.user as any;
                const canUpdateAny = PermissionService.hasPermission(
                    role,
                    permissions || [],
                    PERMISSIONS.UPDATE_ANY_POST
                );
                
                if (!canUpdateAny) {
                    return res.status(403).json({
                        error: 'You can only modify your own posts'
                    });
                }
            }
            
            // Attacher le post à la requête
            req.post = post;
            next();
        } catch (error) {
            res.status(500).json({ error: 'Authorization check failed' });
        }
    };
}

// Utilisation
router.put(
    '/:id',
    authMiddleware,
    checkPostOwnership,
    postController.update
);
```

### 8.3.2 Permissions contextuelles

```typescript
// services/authorization.service.ts
export class AuthorizationService {
    /**
     * Vérifier si un utilisateur peut modifier un post
     */
    static async canUpdatePost(userId: string, postId: string): Promise<boolean> {
        const user = await prisma.user.findUnique({
            where: { id: userId }
        });
        
        const post = await prisma.post.findUnique({
            where: { id: postId }
        });
        
        if (!user || !post) return false;
        
        // 1. Si c'est l'auteur
        if (post.authorId === userId) {
            return PermissionService.hasPermission(
                user.role,
                user.permissions,
                PERMISSIONS.UPDATE_OWN_POST
            );
        }
        
        // 2. Si l'utilisateur a la permission de modifier n'importe quel post
        return PermissionService.hasPermission(
            user.role,
            user.permissions,
            PERMISSIONS.UPDATE_ANY_POST
        );
    }
    
    /**
     * Vérifier si un utilisateur peut supprimer un post
     */
    static async canDeletePost(userId: string, postId: string): Promise<boolean> {
        const user = await prisma.user.findUnique({
            where: { id: userId }
        });
        
        const post = await prisma.post.findUnique({
            where: { id: postId }
        });
        
        if (!user || !post) return false;
        
        // 1. Si c'est l'auteur
        if (post.authorId === userId) {
            return PermissionService.hasPermission(
                user.role,
                user.permissions,
                PERMISSIONS.DELETE_OWN_POST
            );
        }
        
        // 2. Si modérateur/admin
        return PermissionService.hasPermission(
            user.role,
            user.permissions,
            PERMISSIONS.DELETE_ANY_POST
        );
    }
}
```

---

## 8.4 Permissions dynamiques (ABAC)

### 8.4.1 Schéma Prisma étendu

```prisma
model User {
  id          String   @id @default(uuid())
  email       String   @unique
  role        Role     @default(USER)
  
  // Attributs pour ABAC
  department  String?
  level       Int      @default(1)  // Niveau d'ancienneté
  verified    Boolean  @default(false)
  
  posts       Post[]
  
  @@map("users")
}

model Post {
  id          String   @id @default(uuid())
  title       String
  content     String
  published   Boolean  @default(false)
  authorId    String   @map("author_id")
  
  // Attributs pour ABAC
  sensitivity String   @default("public")  // public, internal, confidential
  department  String?
  
  author      User     @relation(fields: [authorId], references: [id])
  
  @@map("posts")
}
```

### 8.4.2 Politique d'accès ABAC

```typescript
// policies/post.policy.ts
interface User {
    id: string;
    role: string;
    department?: string;
    level: number;
    verified: boolean;
}

interface Post {
    id: string;
    authorId: string;
    sensitivity: string;
    department?: string;
    published: boolean;
}

export class PostPolicy {
    /**
     * Règle : Qui peut lire un post ?
     */
    static canRead(user: User, post: Post): boolean {
        // 1. Posts publics : tout le monde
        if (post.published && post.sensitivity === 'public') {
            return true;
        }
        
        // 2. Auteur : toujours
        if (post.authorId === user.id) {
            return true;
        }
        
        // 3. Posts internes : même département et vérifié
        if (post.sensitivity === 'internal') {
            return user.verified && user.department === post.department;
        }
        
        // 4. Posts confidentiels : niveau 3+ dans le département
        if (post.sensitivity === 'confidential') {
            return user.level >= 3 && user.department === post.department;
        }
        
        // 5. Admin : tout
        if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
            return true;
        }
        
        return false;
    }
    
    /**
     * Règle : Qui peut modifier un post ?
     */
    static canUpdate(user: User, post: Post): boolean {
        // 1. Auteur : oui (sauf si publié et sensible)
        if (post.authorId === user.id) {
            if (post.published && post.sensitivity === 'confidential') {
                return user.level >= 3;  // Nécessite un niveau élevé
            }
            return true;
        }
        
        // 2. Modérateur du même département
        if (user.role === 'MODERATOR' && user.department === post.department) {
            return true;
        }
        
        // 3. Admin : tout
        if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') {
            return true;
        }
        
        return false;
    }
}
```

### 8.4.3 Middleware ABAC

```typescript
// middleware/abac.ts
import { Request, Response, NextFunction } from 'express';
import { PostPolicy } from '../policies/post.policy';
import { prisma } from '../config/database';

type PolicyCheck = (user: any, resource: any) => boolean;

/**
 * Middleware ABAC générique
 */
export function enforcePolicy(
    resourceType: 'post' | 'user',
    action: 'read' | 'update' | 'delete',
    getResourceId: (req: Request) => string
) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            // 1. Récupérer l'utilisateur complet
            const userId = req.user!.userId;
            const user = await prisma.user.findUnique({
                where: { id: userId }
            });
            
            if (!user) {
                return res.status(401).json({ error: 'User not found' });
            }
            
            // 2. Récupérer la ressource
            const resourceId = getResourceId(req);
            let resource;
            
            if (resourceType === 'post') {
                resource = await prisma.post.findUnique({
                    where: { id: resourceId }
                });
            }
            
            if (!resource) {
                return res.status(404).json({ error: 'Resource not found' });
            }
            
            // 3. Appliquer la politique
            let allowed = false;
            
            if (resourceType === 'post') {
                switch (action) {
                    case 'read':
                        allowed = PostPolicy.canRead(user as any, resource as any);
                        break;
                    case 'update':
                        allowed = PostPolicy.canUpdate(user as any, resource as any);
                        break;
                    // ... autres actions
                }
            }
            
            if (!allowed) {
                return res.status(403).json({
                    error: 'Access denied by policy',
                    reason: 'Insufficient attributes or context'
                });
            }
            
            // Attacher la ressource à la requête
            req.resource = resource;
            next();
        } catch (error) {
            console.error('ABAC check failed:', error);
            res.status(500).json({ error: 'Authorization check failed' });
        }
    };
}

// Utilisation
router.get(
    '/posts/:id',
    authMiddleware,
    enforcePolicy('post', 'read', req => req.params.id),
    postController.show
);
```

---

## 8.5 Interface d'administration des permissions

### 8.5.1 Endpoints d'administration

```typescript
// controllers/admin.controller.ts
export const adminController = {
    /**
     * Lister tous les utilisateurs avec leurs rôles
     */
    async listUsers(req: Request, res: Response) {
        const users = await prisma.user.findMany({
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                permissions: true,
                createdAt: true,
            }
        });
        
        res.json({ users });
    },
    
    /**
     * Changer le rôle d'un utilisateur
     */
    async updateUserRole(req: Request, res: Response) {
        try {
            const { userId } = req.params;
            const { role } = req.body;
            
            // Validation
            if (!['USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(role)) {
                return res.status(400).json({ error: 'Invalid role' });
            }
            
            // Empêcher de modifier son propre rôle
            if (userId === req.user!.userId) {
                return res.status(403).json({ error: 'Cannot modify your own role' });
            }
            
            // Seul SUPER_ADMIN peut créer d'autres SUPER_ADMIN
            if (role === 'SUPER_ADMIN' && req.user!.role !== 'SUPER_ADMIN') {
                return res.status(403).json({ error: 'Only SUPER_ADMIN can assign SUPER_ADMIN role' });
            }
            
            const user = await prisma.user.update({
                where: { id: userId },
                data: { role }
            });
            
            res.json({
                message: 'Role updated successfully',
                user: {
                    id: user.id,
                    email: user.email,
                    role: user.role
                }
            });
        } catch (error) {
            res.status(500).json({ error: 'Failed to update role' });
        }
    },
    
    /**
     * Ajouter des permissions personnalisées à un utilisateur
     */
    async grantPermissions(req: Request, res: Response) {
        try {
            const { userId } = req.params;
            const { permissions } = req.body;
            
            // Validation
            if (!Array.isArray(permissions)) {
                return res.status(400).json({ error: 'Permissions must be an array' });
            }
            
            const user = await prisma.user.update({
                where: { id: userId },
                data: {
                    permissions: {
                        push: permissions
                    }
                }
            });
            
            res.json({
                message: 'Permissions granted successfully',
                user: {
                    id: user.id,
                    email: user.email,
                    permissions: user.permissions
                }
            });
        } catch (error) {
            res.status(500).json({ error: 'Failed to grant permissions' });
        }
    },
    
    /**
     * Révoquer des permissions
     */
    async revokePermissions(req: Request, res: Response) {
        try {
            const { userId } = req.params;
            const { permissions } = req.body;
            
            const user = await prisma.user.findUnique({
                where: { id: userId }
            });
            
            if (!user) {
                return res.status(404).json({ error: 'User not found' });
            }
            
            // Filtrer les permissions à retirer
            const updatedPermissions = user.permissions.filter(
                p => !permissions.includes(p)
            );
            
            const updatedUser = await prisma.user.update({
                where: { id: userId },
                data: { permissions: updatedPermissions }
            });
            
            res.json({
                message: 'Permissions revoked successfully',
                user: {
                    id: updatedUser.id,
                    email: updatedUser.email,
                    permissions: updatedUser.permissions
                }
            });
        } catch (error) {
            res.status(500).json({ error: 'Failed to revoke permissions' });
        }
    }
};
```

### 8.5.2 Routes d'administration

```typescript
// routes/admin.routes.ts
import express from 'express';
import { authMiddleware } from '../middleware/auth';
import { requireRole } from '../middleware/authorize';
import { adminController } from '../controllers/admin.controller';

const router = express.Router();

// Toutes les routes admin nécessitent ADMIN ou SUPER_ADMIN
router.use(authMiddleware, requireRole('ADMIN', 'SUPER_ADMIN'));

router.get('/users', adminController.listUsers);
router.put('/users/:userId/role', adminController.updateUserRole);
router.post('/users/:userId/permissions', adminController.grantPermissions);
router.delete('/users/:userId/permissions', adminController.revokePermissions);

export default router;
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Rôles** = groupes de permissions (USER, ADMIN...)
2. **Permissions** = actions spécifiques (read:post, delete:user...)
3. **RBAC** = simple et efficace pour la plupart des cas
4. **ABAC** = permissions contextuelles basées sur les attributs
5. **Ownership** = vérifier la propriété d'une ressource
6. **Middleware** = centraliser les vérifications d'autorisation
7. **Hiérarchie** = SUPER_ADMIN > ADMIN > MODERATOR > USER

---

## 🎯 Quiz du chapitre

**Question 1 :** Quelle est la différence entre authentification et autorisation ?

<details>
<summary>Voir la réponse</summary>

- **Authentification** : Vérifier l'identité ("Qui es-tu ?")
- **Autorisation** : Vérifier les permissions ("Que peux-tu faire ?")
</details>

**Question 2 :** Quand utiliser ABAC plutôt que RBAC ?

<details>
<summary>Voir la réponse</summary>

ABAC est préférable quand les permissions dépendent du contexte : heure, localisation, attributs de la ressource, département, niveau d'ancienneté, etc. RBAC suffit pour des permissions statiques simples.
</details>

---

**Prochaine étape :** [Partie III - La sécurité avancée](../partie-3-securite-avancee/chapitre-9-cryptographie-appliquee.md)

