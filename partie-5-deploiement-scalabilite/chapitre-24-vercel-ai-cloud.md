# Chapitre 24 : Build and Deploy sur Vercel AI Cloud

## 📋 Dans ce chapitre

- Introduction à Vercel
- Déploiement d'une application Next.js avec authentification
- Serverless Functions pour l'API
- Edge Functions et Edge Middleware
- Variables d'environnement et secrets
- Intégration avec des bases de données (Vercel Postgres, Neon)
- Monitoring et analytics
- AI features avec Vercel AI SDK

---

## 24.1 Pourquoi Vercel ?

### 24.1.1 Avantages de Vercel

**✅ Performance optimale :**
- CDN global automatique
- Edge Network (300+ locations)
- Image optimization native
- Caching intelligent

**✅ Developer Experience :**
- Deploy en un commit git
- Preview deployments automatiques
- Rollback instantané
- Zero configuration

**✅ Scalabilité automatique :**
- Auto-scaling sans configuration
- Pay-as-you-go
- Pas de serveur à gérer

**✅ Intégration AI native :**
- Vercel AI SDK
- Edge Functions pour l'IA
- Streaming responses
- Rate limiting intégré

### 24.1.2 Architecture Vercel

```
┌─────────────────────────────────────────────────┐
│              Vercel Edge Network                │
│  (CDN Global - 300+ locations)                  │
└────────────┬────────────────────────────────────┘
             │
             ├──> Static Assets (HTML, CSS, JS, Images)
             │
             ├──> Edge Functions (Middleware, Auth checks)
             │
             └──> Serverless Functions (API Routes)
                  └──> Database (Vercel Postgres, Neon, etc.)
```

---

## 24.2 Configuration d'un projet Next.js avec authentification

### 24.2.1 Structure du projet

```
my-auth-app/
├── app/
│   ├── (auth)/
│   │   ├── login/
│   │   │   └── page.tsx
│   │   └── register/
│   │       └── page.tsx
│   ├── (protected)/
│   │   ├── dashboard/
│   │   │   └── page.tsx
│   │   └── profile/
│   │       └── page.tsx
│   ├── api/
│   │   └── auth/
│   │       ├── login/
│   │       │   └── route.ts          # Serverless Function
│   │       ├── register/
│   │       │   └── route.ts
│   │       └── me/
│   │           └── route.ts
│   ├── layout.tsx
│   └── page.tsx
├── middleware.ts                      # Edge Middleware
├── lib/
│   ├── auth.ts
│   └── db.ts                          # Prisma client
├── prisma/
│   └── schema.prisma
├── .env.local
├── next.config.js
└── package.json
```

### 24.2.2 Configuration Next.js

```javascript
// next.config.js
/** @type {import('next').NextConfig} */
const nextConfig = {
  // Optimisations pour Vercel
  experimental: {
    serverActions: true,
  },
  
  // Image optimization
  images: {
    domains: ['avatars.githubusercontent.com', 'lh3.googleusercontent.com'],
  },
  
  // Headers de sécurité
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
```

---

## 24.3 Edge Middleware pour l'authentification

### 24.3.1 Middleware principal

```typescript
// middleware.ts
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Cette fonction s'exécute sur le Edge Network (ultra-rapide)
export async function middleware(request: NextRequest) {
  const token = request.cookies.get('auth-token')?.value;
  const { pathname } = request.nextUrl;
  
  // Routes publiques
  const publicRoutes = ['/', '/login', '/register', '/api/auth/login', '/api/auth/register'];
  const isPublicRoute = publicRoutes.some(route => pathname.startsWith(route));
  
  // Si route publique, laisser passer
  if (isPublicRoute) {
    return NextResponse.next();
  }
  
  // Si pas de token, redirect vers login
  if (!token) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', pathname);
    return NextResponse.redirect(url);
  }
  
  // Vérifier le token (JWT)
  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    
    // Ajouter les infos user dans les headers (accessible par les API routes)
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-user-id', payload.userId as string);
    requestHeaders.set('x-user-role', payload.role as string);
    
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  } catch (error) {
    // Token invalide ou expiré
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('error', 'session_expired');
    
    const response = NextResponse.redirect(url);
    response.cookies.delete('auth-token');
    return response;
  }
}

// Configuration : sur quelles routes le middleware s'applique
export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
```

---

## 24.4 Serverless API Routes

### 24.4.1 API de Login

```typescript
// app/api/auth/login/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { SignJWT } from 'jose';
import { prisma } from '@/lib/db';
import bcrypt from 'bcrypt';

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    
    // Validation
    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }
    
    // Récupérer l'utilisateur
    const user = await prisma.user.findUnique({
      where: { email }
    });
    
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }
    
    // Vérifier le mot de passe
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    
    if (!isValidPassword) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }
    
    // Générer le JWT avec jose (edge-compatible)
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const token = await new SignJWT({
      userId: user.id,
      email: user.email,
      role: user.role
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(secret);
    
    // Créer la réponse avec le cookie
    const response = NextResponse.json({
      message: 'Login successful',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
    
    // Définir le cookie httpOnly
    response.cookies.set('auth-token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60, // 7 jours
      path: '/',
    });
    
    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
```

### 24.4.2 API protégée avec user context

```typescript
// app/api/profile/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    // Récupérer l'userId depuis le header (ajouté par le middleware)
    const userId = request.headers.get('x-user-id');
    
    if (!userId) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }
    
    // Récupérer le profil
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatar: true,
        createdAt: true
      }
    });
    
    return NextResponse.json({ user });
  } catch (error) {
    console.error('Profile error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
```

---

## 24.5 Configuration de la base de données

### 24.5.1 Option 1 : Vercel Postgres

```bash
# Installer le package Vercel Postgres
npm install @vercel/postgres
```

```typescript
// lib/db.ts
import { sql } from '@vercel/postgres';

export async function getUser(email: string) {
  const result = await sql`
    SELECT * FROM users WHERE email = ${email}
  `;
  return result.rows[0];
}
```

**Configuration dans Vercel Dashboard :**
1. Aller dans votre projet Vercel
2. Settings → Storage → Create Database → Postgres
3. Les variables d'environnement sont automatiquement ajoutées

### 24.5.2 Option 2 : Neon (Serverless Postgres)

```bash
# Installer Prisma
npm install prisma @prisma/client
npx prisma init
```

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  directUrl = env("DIRECT_URL") // Pour les migrations
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  name         String
  passwordHash String   @map("password_hash")
  role         String   @default("USER")
  createdAt    DateTime @default(now()) @map("created_at")
  
  @@map("users")
}
```

```typescript
// lib/db.ts
import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: ['error'],
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
```

**Configuration Neon :**
1. Créer un compte sur https://neon.tech
2. Créer une base de données
3. Copier la connection string
4. Ajouter dans Vercel : `DATABASE_URL` et `DIRECT_URL`

---

## 24.6 Variables d'environnement sur Vercel

### 24.6.1 Configuration dans Vercel Dashboard

```bash
# Variables nécessaires
JWT_SECRET=your-super-secret-key-min-256-bits
DATABASE_URL=postgresql://...
DIRECT_URL=postgresql://... (pour migrations Prisma)
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
```

**Dans Vercel Dashboard :**
1. Settings → Environment Variables
2. Ajouter chaque variable
3. Sélectionner les environnements : Production, Preview, Development

### 24.6.2 Variables publiques vs privées

```typescript
// ✅ Variables PRIVÉES (côté serveur uniquement)
process.env.JWT_SECRET
process.env.DATABASE_URL

// ✅ Variables PUBLIQUES (exposées au client)
// Préfixe NEXT_PUBLIC_ obligatoire
process.env.NEXT_PUBLIC_APP_URL
process.env.NEXT_PUBLIC_API_URL
```

---

## 24.7 Déploiement

### 24.7.1 Déploiement via Git (Recommandé)

```bash
# 1. Créer un repo Git
git init
git add .
git commit -m "Initial commit"

# 2. Push sur GitHub
git remote add origin https://github.com/username/my-auth-app.git
git push -u origin main

# 3. Connecter à Vercel
# → Aller sur vercel.com
# → Import Git Repository
# → Sélectionner votre repo
# → Configure & Deploy
```

**Vercel détecte automatiquement Next.js et configure tout !**

### 24.7.2 Déploiement via CLI

```bash
# Installer Vercel CLI
npm install -g vercel

# Login
vercel login

# Deploy
vercel

# Deploy en production
vercel --prod
```

### 24.7.3 Migrations de base de données

```bash
# Avant le premier déploiement, générer et appliquer les migrations
npx prisma migrate dev --name init

# Pour déployer les migrations en production
npx prisma migrate deploy
```

**Dans Vercel, ajouter un script de build :**

```json
// package.json
{
  "scripts": {
    "build": "prisma generate && prisma migrate deploy && next build"
  }
}
```

---

## 24.8 Preview Deployments

### 24.8.1 Fonctionnement

**Chaque PR (Pull Request) crée automatiquement un preview :**

```
main branch → https://my-app.vercel.app (Production)

feature/login branch → https://my-app-git-feature-login-username.vercel.app (Preview)
```

**Avantages :**
- Tester avant de merger
- Partager avec l'équipe
- URL unique par commit
- Base de données de preview (optionnel)

### 24.8.2 Configuration des previews

```javascript
// vercel.json
{
  "git": {
    "deploymentEnabled": {
      "main": true,
      "develop": true
    }
  },
  "env": {
    "DATABASE_URL": "@database-url-preview"
  },
  "build": {
    "env": {
      "NEXT_PUBLIC_APP_URL": "https://my-app-git-$VERCEL_GIT_COMMIT_REF-username.vercel.app"
    }
  }
}
```

---

## 24.9 Monitoring et Analytics

### 24.9.1 Vercel Analytics

```bash
npm install @vercel/analytics
```

```typescript
// app/layout.tsx
import { Analytics } from '@vercel/analytics/react';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
```

**Metrics disponibles :**
- Page views
- User sessions
- Core Web Vitals (LCP, FID, CLS)
- Custom events

### 24.9.2 Vercel Speed Insights

```bash
npm install @vercel/speed-insights
```

```typescript
// app/layout.tsx
import { SpeedInsights } from '@vercel/speed-insights/next';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
```

---

## 24.10 Vercel AI SDK (Bonus)

### 24.10.1 Intégration de l'IA dans l'authentification

```bash
npm install ai @ai-sdk/openai
```

```typescript
// app/api/ai/chat-support/route.ts
import { openai } from '@ai-sdk/openai';
import { streamText } from 'ai';

export async function POST(req: Request) {
  const { messages } = await req.json();
  
  const result = await streamText({
    model: openai('gpt-4'),
    system: `You are a helpful authentication support assistant. 
             Help users with login issues, password reset, and 2FA setup.`,
    messages,
  });
  
  return result.toAIStreamResponse();
}
```

### 24.10.2 Détection d'anomalies avec IA

```typescript
// Utiliser l'IA pour détecter les comportements suspects
import { openai } from '@ai-sdk/openai';

async function detectAnomalousLogin(loginData: {
  userId: string;
  ipAddress: string;
  location: string;
  device: string;
}) {
  const historicalLogins = await getRecentLogins(loginData.userId);
  
  const analysis = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      {
        role: 'system',
        content: 'Analyze if this login attempt is suspicious based on historical patterns.'
      },
      {
        role: 'user',
        content: JSON.stringify({
          currentLogin: loginData,
          history: historicalLogins
        })
      }
    ]
  });
  
  return analysis.choices[0].message.content;
}
```

---

## 24.11 Optimisations de performance

### 24.11.1 Image Optimization

```typescript
// Utiliser next/image (optimisé automatiquement par Vercel)
import Image from 'next/image';

export function UserAvatar({ src, name }: { src: string; name: string }) {
  return (
    <Image
      src={src}
      alt={name}
      width={40}
      height={40}
      className="rounded-full"
      priority={false} // Lazy load
    />
  );
}
```

### 24.11.2 Edge Functions pour les checks d'auth

```typescript
// app/api/auth/check/route.ts
export const runtime = 'edge'; // ⚡ S'exécute sur le Edge Network

import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

export async function GET(request: NextRequest) {
  const token = request.cookies.get('auth-token')?.value;
  
  if (!token) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  
  try {
    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const { payload } = await jwtVerify(token, secret);
    
    return NextResponse.json({
      authenticated: true,
      user: payload
    });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
}
```

---

## 24.12 Checklist de déploiement

### ✅ Avant le déploiement

- [ ] Variables d'environnement configurées
- [ ] Base de données provisionnée (Vercel Postgres ou Neon)
- [ ] Migrations appliquées
- [ ] Tests passent localement
- [ ] Build réussit : `npm run build`
- [ ] Variables publiques avec préfixe `NEXT_PUBLIC_`
- [ ] Secrets sécurisés (JWT_SECRET > 256 bits)

### ✅ Configuration Vercel

- [ ] Domaine personnalisé configuré (optionnel)
- [ ] SSL automatique activé (par défaut)
- [ ] Analytics installé
- [ ] Headers de sécurité configurés
- [ ] Rate limiting activé (si nécessaire)
- [ ] Preview deployments activés

### ✅ Après le déploiement

- [ ] Tester le login/register
- [ ] Vérifier les cookies (httpOnly, secure)
- [ ] Tester les routes protégées
- [ ] Vérifier les redirections
- [ ] Tester sur mobile
- [ ] Monitoring actif

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Vercel = Platform moderne** : Zero-config, auto-scaling, global CDN
2. **Edge Middleware** : Ultra-rapide pour l'authentification
3. **Serverless Functions** : API routes sans serveur à gérer
4. **Preview Deployments** : Test automatique de chaque PR
5. **Analytics natif** : Performance et comportement utilisateur
6. **AI SDK** : Intégration IA facile (support, détection anomalies)
7. **Database options** : Vercel Postgres ou Neon (serverless)

---

## 🎯 Commandes essentielles

```bash
# Déployer
vercel

# Déployer en production
vercel --prod

# Voir les logs
vercel logs

# Lister les déploiements
vercel ls

# Rollback
vercel rollback [deployment-url]

# Variables d'environnement
vercel env add
vercel env ls
```

---

**Prochaine étape :** [Annexes - Glossaire](../annexes/glossaire.md)

---

**Votre application d'authentification est maintenant déployée sur la plateforme la plus performante du marché ! 🚀**

