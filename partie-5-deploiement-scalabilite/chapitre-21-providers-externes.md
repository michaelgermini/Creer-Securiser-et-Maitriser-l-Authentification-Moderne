# Chapitre 21 : Intégrer un provider externe

## 📋 Auth0, Supabase, Clerk

### 21.1 Auth0

```typescript
// Configuration
import { auth } from 'express-openid-connect';

app.use(auth({
  authRequired: false,
  auth0Logout: true,
  secret: process.env.AUTH0_SECRET,
  baseURL: process.env.BASE_URL,
  clientID: process.env.AUTH0_CLIENT_ID,
  issuerBaseURL: process.env.AUTH0_ISSUER_BASE_URL
}));

// Route protégée
app.get('/profile', requiresAuth(), (req, res) => {
  res.json(req.oidc.user);
});
```

**✅ Avantages :** Mature, feature-rich, SOC2 compliant
**❌ Inconvénients :** Coûteux à grande échelle

### 21.2 Supabase

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_ANON_KEY!
);

// Sign up
const { data, error } = await supabase.auth.signUp({
  email: 'user@example.com',
  password: 'password123'
});

// Sign in
const { data, error } = await supabase.auth.signInWithPassword({
  email: 'user@example.com',
  password: 'password123'
});
```

**✅ Avantages :** Open-source, PostgreSQL inclus, real-time
**❌ Inconvénients :** Moins de fonctionnalités que Auth0

### 21.3 Clerk

```tsx
// Frontend React
import { ClerkProvider, SignIn, SignUp, UserButton } from '@clerk/clerk-react';

function App() {
  return (
    <ClerkProvider publishableKey={process.env.CLERK_PUBLISHABLE_KEY}>
      <SignIn />
      <UserButton />
    </ClerkProvider>
  );
}
```

**✅ Avantages :** UX excellente, composants React prêts
**❌ Inconvénients :** Nouveau, moins d'intégrations

### 21.4 Comparaison

| | Auth0 | Supabase | Clerk | Custom |
|---|-------|----------|-------|--------|
| **Coût** | 💰💰💰 | 💰 | 💰💰 | Gratuit |
| **Setup** | 🟡 Moyen | 🟢 Rapide | 🟢 Très rapide | 🔴 Long |
| **Contrôle** | 🟡 Limité | 🟢 Bon | 🟡 Moyen | 🟢 Total |
| **Maintenance** | ✅ Aucune | ✅ Minimale | ✅ Minimale | ❌ Vous |

---

**Prochaine étape :** [Chapitre 22 - Million d'utilisateurs](./chapitre-22-gestion-million-utilisateurs.md)

