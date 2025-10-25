# Chapitre 20 : Surveiller et auditer la sécurité

## 📋 Logs, alertes, monitoring

### 20.1 Logging avec Winston

```typescript
// utils/logger.ts
import winston from 'winston';

export const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' }),
  ]
});

// Usage
logger.info('User logged in', { userId: '123', ip: '1.2.3.4' });
logger.error('Login failed', { email: 'user@example.com', reason: 'invalid_password' });
```

### 20.2 Monitoring avec Sentry

```typescript
// app.ts
import * as Sentry from '@sentry/node';

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 1.0
});

// Capturer les erreurs
try {
  await login(email, password);
} catch (error) {
  Sentry.captureException(error);
  throw error;
}
```

### 20.3 Alertes de sécurité

```typescript
// Détecter tentatives de brute-force
async function detectBruteForce(ipAddress: string) {
  const recentFailures = await prisma.loginLog.count({
    where: {
      ipAddress,
      success: false,
      timestamp: { gte: new Date(Date.now() - 5 * 60 * 1000) }
    }
  });
  
  if (recentFailures > 10) {
    await sendAlert({
      type: 'BRUTE_FORCE_DETECTED',
      ipAddress,
      failureCount: recentFailures
    });
  }
}
```

### 20.4 Métriques

```typescript
// Utiliser Prometheus + Grafana
import client from 'prom-client';

const loginCounter = new client.Counter({
  name: 'auth_logins_total',
  help: 'Total number of login attempts',
  labelNames: ['status']
});

// Incrémenter
loginCounter.inc({ status: 'success' });
loginCounter.inc({ status: 'failure' });
```

---

**Prochaine étape :** [Chapitre 21 - Providers externes](./chapitre-21-providers-externes.md)

