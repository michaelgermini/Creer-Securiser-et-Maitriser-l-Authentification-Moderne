# Chapitre 19 : Déploiement d'un serveur d'authentification

## 📋 Configuration Docker, Railway, Render, Vercel

### 19.1 Docker

```dockerfile
# Dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:18-alpine
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY package*.json ./

EXPOSE 3000
CMD ["npm", "start"]
```

```yaml
# docker-compose.yml
version: '3.8'
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      DATABASE_URL: postgresql://user:password@db:5432/authdb
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      - db
  
  db:
    image: postgres:15
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
      POSTGRES_DB: authdb
    volumes:
      - postgres_data:/var/lib/postgresql/data

volumes:
  postgres_data:
```

### 19.2 Railway (Recommandé)

**✅ Simple, rapide, auto-scaling**

```bash
# 1. Installer Railway CLI
npm i -g @railway/cli

# 2. Login
railway login

# 3. Créer un projet
railway init

# 4. Add PostgreSQL
railway add

# 5. Deploy
railway up
```

### 19.3 Render

**✅ Alternative gratuite à Heroku**

```yaml
# render.yaml
services:
  - type: web
    name: auth-api
    env: node
    buildCommand: npm install && npx prisma generate && npm run build
    startCommand: npm start
    envVars:
      - key: DATABASE_URL
        fromDatabase:
          name: authdb
          property: connectionString
      - key: JWT_SECRET
        generateValue: true

databases:
  - name: authdb
    databaseName: authdb
    user: authuser
```

### 19.4 Vercel (Frontend + Serverless Functions)

```typescript
// api/auth/login.ts
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  
  // Logique de login
}
```

### 19.5 Variables d'environnement

```bash
# .env.production
DATABASE_URL=postgresql://...
JWT_SECRET=your-super-secret-key
JWT_REFRESH_SECRET=another-secret
ENCRYPTION_KEY=32-byte-hex-key
FRONTEND_URL=https://myapp.com
SMTP_HOST=smtp.sendgrid.net
SMTP_USER=apikey
SMTP_PASS=SG.xxx
```

---

**Prochaine étape :** [Chapitre 20 - Surveiller et auditer](./chapitre-20-surveiller-auditer.md)

