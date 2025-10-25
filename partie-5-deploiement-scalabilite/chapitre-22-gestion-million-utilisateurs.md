# Chapitre 22 : Gestion d'un million d'utilisateurs

## 📋 Optimisation, caching, CDN

### 22.1 Caching avec Redis

```typescript
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL);

// Cache des sessions
async function getUser(userId: string) {
  // 1. Check cache
  const cached = await redis.get(`user:${userId}`);
  if (cached) return JSON.parse(cached);
  
  // 2. Si pas en cache, récupérer depuis DB
  const user = await prisma.user.findUnique({ where: { id: userId } });
  
  // 3. Mettre en cache (TTL 1h)
  await redis.setex(`user:${userId}`, 3600, JSON.stringify(user));
  
  return user;
}
```

### 22.2 Connection Pooling

```typescript
// prisma/schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  // Connection pool
  connectionLimit = 20
}
```

### 22.3 Load Balancing

```nginx
# nginx.conf
upstream backend {
    least_conn;
    server backend1:3000;
    server backend2:3000;
    server backend3:3000;
}

server {
    listen 80;
    location / {
        proxy_pass http://backend;
    }
}
```

### 22.4 CDN pour static assets

```typescript
// Servir les assets depuis CDN
const ASSETS_CDN = 'https://cdn.myapp.com';

<img src={`${ASSETS_CDN}/avatars/${user.id}.jpg`} />
```

### 22.5 Database Sharding

```typescript
// Sharding par user ID
function getShardForUser(userId: string) {
  const hash = parseInt(userId.substring(0, 8), 16);
  const shardCount = 4;
  return hash % shardCount;
}

const shard = getShardForUser(userId);
const db = prismaClients[shard];  // Connexion au bon shard
```

### 22.6 Optimisations diverses

```typescript
// 1. Indexes sur colonnes fréquemment recherchées
@@index([email])
@@index([createdAt])

// 2. Sélection partielle
const user = await prisma.user.findUnique({
  where: { id },
  select: { id: true, email: true, name: true }  // Pas tout !
});

// 3. Batch operations
await prisma.user.createMany({
  data: users,
  skipDuplicates: true
});

// 4. Pagination
const users = await prisma.user.findMany({
  take: 20,
  skip: page * 20,
  cursor: { id: lastUserId }
});
```

---

**Prochaine étape :** [Chapitre 23 - Le futur du login](./chapitre-23-futur-du-login.md)

