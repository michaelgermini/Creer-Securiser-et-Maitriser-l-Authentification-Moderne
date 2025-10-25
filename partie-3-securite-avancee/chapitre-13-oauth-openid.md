# Chapitre 13 : OAuth 2.0 et OpenID Connect

## 📋 Dans ce chapitre

- OAuth 2.0 : concepts et flows
- OpenID Connect : authentification avec OAuth
- Implémentation : "Se connecter avec Google/GitHub"
- Sécurité et bonnes pratiques

---

## 13.1 OAuth 2.0 : Les bases

### 13.1.1 Qu'est-ce qu'OAuth 2.0 ?

**OAuth 2.0 = Protocole d'AUTORISATION** (pas d'authentification !)

**Exemple concret :**
```
Vous voulez qu'une app tiercelise votre calendrier Google
  ↓
Vous donnez l'autorisation via OAuth 2.0
  ↓
L'app obtient un "access token" pour accéder à votre calendrier
  ↓
MAIS l'app ne connaît PAS votre mot de passe Google !
```

### 13.1.2 Les acteurs

```
┌────────────────┐
│ Resource Owner │  (Vous, l'utilisateur)
└────────┬───────┘
         │
         │ Veut utiliser
         ▼
┌────────────────┐
│     Client     │  (Application tierce)
└────────┬───────┘
         │
         │ Demande autorisation à
         ▼
┌──────────────────────┐
│ Authorization Server │  (Google, GitHub...)
└──────────┬───────────┘
           │
           │ Fournit access token pour
           ▼
┌────────────────────┐
│  Resource Server   │  (API Google Calendar)
└────────────────────┘
```

### 13.1.3 Authorization Code Flow (le plus sûr)

```
1. User clique "Login with Google"
   │
   ▼
2. Redirect vers Google avec :
   https://accounts.google.com/oauth/authorize?
     client_id=YOUR_CLIENT_ID
     &redirect_uri=https://yourapp.com/callback
     &response_type=code
     &scope=openid profile email
   │
   ▼
3. User se connecte sur Google et accepte
   │
   ▼
4. Google redirect vers :
   https://yourapp.com/callback?code=AUTH_CODE_123
   │
   ▼
5. Votre backend échange le code contre un token :
   POST https://oauth2.googleapis.com/token
   {
     "code": "AUTH_CODE_123",
     "client_id": "YOUR_CLIENT_ID",
     "client_secret": "YOUR_SECRET",
     "redirect_uri": "https://yourapp.com/callback",
     "grant_type": "authorization_code"
   }
   │
   ▼
6. Google retourne :
   {
     "access_token": "ya29.a0AfH6SMB...",
     "refresh_token": "1//0gHs...",
     "expires_in": 3600,
     "token_type": "Bearer",
     "id_token": "eyJhbGciOiJSUzI1NiIs..."  ← OpenID Connect
   }
   │
   ▼
7. Votre app peut maintenant utiliser l'access_token
   pour appeler les APIs Google
```

---

## 13.2 OpenID Connect : L'authentification

### 13.2.1 OAuth vs OpenID Connect

```
┌──────────────────────────────────────────────┐
│              OAuth 2.0                       │
│  "Donne-moi accès à tes données"            │
│  → Autorisation uniquement                   │
└──────────────────────────────────────────────┘

┌──────────────────────────────────────────────┐
│          OpenID Connect (OIDC)               │
│  OAuth 2.0 + Authentification                │
│  "Qui es-tu ?" + "Donne-moi accès"          │
│  → Retourne un ID Token (JWT)               │
└──────────────────────────────────────────────┘
```

### 13.2.2 ID Token (JWT)

```json
// Decoded ID Token
{
  "iss": "https://accounts.google.com",  // Issuer
  "sub": "10769150350006150715113082367",  // Subject (user ID)
  "aud": "your-client-id.apps.googleusercontent.com",
  "exp": 1609459200,
  "iat": 1609455600,
  "email": "user@example.com",
  "email_verified": true,
  "name": "John Doe",
  "picture": "https://lh3.googleusercontent.com/...",
  "given_name": "John",
  "family_name": "Doe"
}
```

---

## 13.3 Implémentation : Login with Google

### 13.3.1 Configuration Google Console

1. Aller sur https://console.cloud.google.com/
2. Créer un nouveau projet
3. APIs & Services → Credentials
4. Create Credentials → OAuth 2.0 Client ID
5. Configurer :
   - Authorized redirect URIs: `https://yourapp.com/api/auth/google/callback`
6. Copier Client ID et Client Secret

### 13.3.2 Backend avec Passport.js

```typescript
// config/passport.ts
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { prisma } from './database';

passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    callbackURL: '/api/auth/google/callback',
    scope: ['profile', 'email']
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      // Récupérer les infos du profil Google
      const email = profile.emails?.[0].value;
      const name = profile.displayName;
      const googleId = profile.id;
      const avatar = profile.photos?.[0].value;
      
      // Chercher ou créer l'utilisateur
      let user = await prisma.user.findUnique({
        where: { googleId }
      });
      
      if (!user) {
        // Vérifier si un compte existe avec cet email
        user = await prisma.user.findUnique({
          where: { email }
        });
        
        if (user) {
          // Lier le compte Google au compte existant
          user = await prisma.user.update({
            where: { id: user.id },
            data: { googleId, avatar }
          });
        } else {
          // Créer un nouveau compte
          user = await prisma.user.create({
            data: {
              email: email!,
              name,
              googleId,
              avatar,
              isEmailVerified: true,  // Google a déjà vérifié l'email
              passwordHash: ''  // Pas de mot de passe pour OAuth
            }
          });
        }
      }
      
      done(null, user);
    } catch (error) {
      done(error, undefined);
    }
  }
));
```

### 13.3.3 Routes OAuth

```typescript
// routes/auth.routes.ts
import passport from 'passport';

// Initier le flow OAuth
router.get('/google',
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false
  })
);

// Callback après autorisation
router.get('/google/callback',
  passport.authenticate('google', {
    session: false,
    failureRedirect: '/login?error=oauth_failed'
  }),
  async (req, res) => {
    const user = req.user as User;
    
    // Générer vos propres tokens
    const accessToken = generateToken(user);
    const refreshToken = await generateRefreshToken(user.id);
    
    // Définir les cookies
    res.cookie('accessToken', accessToken, { ... });
    res.cookie('refreshToken', refreshToken, { ... });
    
    // Rediriger vers le frontend
    res.redirect(process.env.FRONTEND_URL + '/dashboard');
  }
);
```

### 13.3.4 Frontend : Bouton OAuth

```tsx
// components/GoogleLoginButton.tsx
export function GoogleLoginButton() {
    const handleGoogleLogin = () => {
        // Rediriger vers votre endpoint OAuth
        window.location.href = '/api/auth/google';
    };
    
    return (
        <button
            onClick={handleGoogleLogin}
            className="flex items-center gap-2 px-4 py-2 border rounded"
        >
            <img src="/google-icon.svg" alt="Google" className="w-5 h-5" />
            Continue with Google
        </button>
    );
}
```

---

## 13.4 GitHub OAuth (exemple alternatif)

```typescript
// config/passport.ts
import { Strategy as GitHubStrategy } from 'passport-github2';

passport.use(new GitHubStrategy({
    clientID: process.env.GITHUB_CLIENT_ID!,
    clientSecret: process.env.GITHUB_CLIENT_SECRET!,
    callbackURL: '/api/auth/github/callback'
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails?.[0].value;
      const name = profile.displayName || profile.username;
      const githubId = profile.id;
      const avatar = profile.photos?.[0].value;
      
      // Même logique que Google...
      
      done(null, user);
    } catch (error) {
      done(error, undefined);
    }
  }
));

// Routes
router.get('/github', passport.authenticate('github', { scope: ['user:email'] }));
router.get('/github/callback', passport.authenticate('github', { session: false }), ...);
```

---

## 13.5 Sécurité OAuth

### 13.5.1 State parameter (protection CSRF)

```typescript
// Générer un state aléatoire
const state = crypto.randomBytes(32).toString('hex');

// Stocker en session
req.session.oauthState = state;

// Ajouter aux paramètres OAuth
const authUrl = `https://accounts.google.com/oauth/authorize?` +
  `client_id=${CLIENT_ID}` +
  `&redirect_uri=${REDIRECT_URI}` +
  `&response_type=code` +
  `&scope=openid%20profile%20email` +
  `&state=${state}`;  // ⭐ Protection CSRF

// Dans le callback, vérifier le state
router.get('/google/callback', (req, res) => {
    const { state, code } = req.query;
    
    if (state !== req.session.oauthState) {
        return res.status(403).json({ error: 'Invalid state parameter' });
    }
    
    // Continuer le flow...
});
```

### 13.5.2 PKCE (Proof Key for Code Exchange)

**Pour les applications SPA et mobiles (pas de client secret) :**

```typescript
import crypto from 'crypto';

// 1. Générer un code_verifier
const codeVerifier = crypto.randomBytes(32).toString('base64url');

// 2. Générer le code_challenge
const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

// 3. Initier le flow avec code_challenge
const authUrl = `https://accounts.google.com/oauth/authorize?` +
    `client_id=${CLIENT_ID}` +
    `&redirect_uri=${REDIRECT_URI}` +
    `&response_type=code` +
    `&code_challenge=${codeChallenge}` +  // ⭐ PKCE
    `&code_challenge_method=S256`;

// 4. Échanger le code avec code_verifier
const tokenResponse = await axios.post('https://oauth2.googleapis.com/token', {
    code,
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,  // ⭐ PKCE
    grant_type: 'authorization_code'
});
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **OAuth 2.0** = Autorisation (accès aux données)
2. **OpenID Connect** = OAuth + Authentification (qui es-tu?)
3. **Authorization Code Flow** = Le plus sécurisé
4. **ID Token** = JWT contenant les infos utilisateur
5. **State parameter** = Protection CSRF obligatoire
6. **PKCE** = Pour SPA et mobile (sans client secret)
7. **Ne jamais exposer** le client secret côté frontend

---

**Prochaine étape :** [Chapitre 14 - Sécuriser les API REST et GraphQL](./chapitre-14-securiser-api.md)

