# Chapitre 1 : Pourquoi le login est essentiel

## 📋 Dans ce chapitre

- L'histoire de l'authentification
- Les différents types d'authentification
- Les erreurs classiques et leurs conséquences
- Pourquoi la sécurité du login est critique

---

## 1.1 L'histoire de l'authentification

### Les débuts : les mots de passe papier (années 1960)

L'authentification informatique est née avec les premiers systèmes multi-utilisateurs. En 1961, le **Compatible Time-Sharing System (CTSS)** du MIT fut l'un des premiers systèmes à implémenter un mécanisme de mot de passe.

**Anecdote historique :** En 1962, un chercheur du MIT a accidentellement imprimé tous les mots de passe sur une imprimante partagée, causant la première "fuite de données" de l'histoire informatique.

### L'ère des bases de données (années 1970-1980)

Avec l'arrivée des bases de données relationnelles, les systèmes ont commencé à stocker les informations d'utilisateurs de manière structurée. Problème : **les mots de passe étaient stockés en clair** !

```sql
-- ❌ Pratique des années 70 (DANGEREUSE)
CREATE TABLE users (
    username VARCHAR(50),
    password VARCHAR(50)  -- Stocké en clair !
);
```

En 1976, Robert Morris et Ken Thompson développent **crypt()**, la première fonction de hashing pour Unix, révolutionnant la sécurité des mots de passe.

### L'explosion du web (années 1990-2000)

Avec l'internet grand public, l'authentification devient un enjeu majeur :

- **1994** : Netscape invente les **cookies** pour maintenir l'état de session
- **1995** : SSL/TLS est créé pour sécuriser les communications
- **1997** : Les premiers systèmes de **Single Sign-On (SSO)** apparaissent

### L'ère moderne (2010-aujourd'hui)

- **2012** : OAuth 2.0 devient le standard pour les API
- **2014** : JSON Web Tokens (JWT) gagnent en popularité
- **2019** : WebAuthn standardise l'authentification sans mot de passe
- **2023** : Les Passkeys commencent à remplacer les mots de passe traditionnels

---

## 1.2 Les grands types d'authentification

### 1.2.1 Authentification par mot de passe (Password-based)

**Le plus répandu**, mais aussi le plus vulnérable.

**Principe :** L'utilisateur prouve son identité en fournissant un secret qu'il est censé être le seul à connaître.

```javascript
// Exemple simple de vérification
async function login(email, password) {
    const user = await db.user.findUnique({ where: { email } });
    const isValid = await bcrypt.compare(password, user.passwordHash);
    return isValid ? generateToken(user) : null;
}
```

**✅ Avantages :**
- Simple à implémenter
- Familier pour les utilisateurs
- Fonctionne partout (web, mobile, CLI...)

**❌ Inconvénients :**
- Vulnérable aux fuites de données
- Les utilisateurs choisissent des mots de passe faibles
- Peut être ciblé par brute-force
- Nécessite une politique de rotation

---

### 1.2.2 Authentification par session (Session-based)

**Le modèle classique** du web traditionnel.

**Principe :** Après connexion, le serveur crée une session identifiée par un ID stocké dans un cookie.

```
┌─────────┐                    ┌─────────┐
│ Client  │                    │ Server  │
└────┬────┘                    └────┬────┘
     │                              │
     │  1. POST /login              │
     │  email + password            │
     ├─────────────────────────────>│
     │                              │
     │  2. Set-Cookie: sessionId    │
     │<─────────────────────────────┤
     │                              │
     │  3. GET /profile             │
     │  Cookie: sessionId           │
     ├─────────────────────────────>│
     │                              │
     │  4. User data                │
     │<─────────────────────────────┤
```

**✅ Avantages :**
- Le serveur a un contrôle total (peut révoquer instantanément)
- Pas de données sensibles côté client
- Sécurisé avec cookies httpOnly

**❌ Inconvénients :**
- Nécessite un stockage côté serveur (Redis, base de données)
- Difficilement scalable sans sticky sessions
- Problématique pour les API RESTful

---

### 1.2.3 Authentification par token (Token-based / JWT)

**L'approche moderne** pour les API et applications distribuées.

**Principe :** Le serveur génère un token signé contenant les informations de l'utilisateur. Le client envoie ce token à chaque requête.

```javascript
// Structure d'un JWT
{
    "header": {
        "alg": "HS256",
        "typ": "JWT"
    },
    "payload": {
        "userId": "123",
        "email": "user@example.com",
        "role": "admin",
        "exp": 1735689600
    },
    "signature": "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
}
```

**✅ Avantages :**
- Stateless (pas de stockage serveur)
- Parfait pour les microservices
- Fonctionne entre domaines différents
- Facile à scaler

**❌ Inconvénients :**
- Impossible de révoquer avant expiration
- Taille plus importante qu'un sessionId
- Vulnérable si le secret est compromis

---

### 1.2.4 Authentification à deux facteurs (2FA)

**La couche de sécurité supplémentaire.**

**Principe :** Combiner deux facteurs d'authentification parmi :
- **Ce que vous savez** (mot de passe)
- **Ce que vous possédez** (téléphone, clé hardware)
- **Ce que vous êtes** (biométrie)

**Exemples courants :**

```javascript
// TOTP (Time-based One-Time Password)
import speakeasy from 'speakeasy';

const secret = speakeasy.generateSecret();
const token = speakeasy.totp({
    secret: secret.base32,
    encoding: 'base32'
});

// Vérifie que le code est valide
const verified = speakeasy.totp.verify({
    secret: secret.base32,
    encoding: 'base32',
    token: userProvidedCode,
    window: 2  // Accepte ±60 secondes
});
```

**✅ Avantages :**
- Protection contre le vol de mot de passe
- Réduit drastiquement les accès non autorisés
- Requis pour les comptes sensibles (finance, admin...)

**❌ Inconvénients :**
- Friction pour l'utilisateur
- Nécessite un appareil secondaire
- Peut être contourné par phishing sophistiqué

---

### 1.2.5 Authentification biométrique

**L'avenir de l'authentification ?**

**Types :**
- Empreinte digitale
- Reconnaissance faciale
- Reconnaissance vocale
- Scan de l'iris

```javascript
// Utilisation de WebAuthn pour la biométrie
async function registerBiometric() {
    const credential = await navigator.credentials.create({
        publicKey: {
            challenge: new Uint8Array(32),
            rp: { name: "Mon App" },
            user: {
                id: new Uint8Array(16),
                name: "user@example.com",
                displayName: "User Name"
            },
            pubKeyCredParams: [{ alg: -7, type: "public-key" }],
            authenticatorSelection: {
                authenticatorAttachment: "platform",
                userVerification: "required"
            }
        }
    });
}
```

**✅ Avantages :**
- Expérience utilisateur fluide
- Impossible à oublier ou voler
- Très sécurisé

**❌ Inconvénients :**
- Nécessite du matériel spécifique
- Préoccupations vie privée
- Impossible à changer si compromis

---

### 1.2.6 OAuth 2.0 / Social Login

**"Se connecter avec Google/Facebook/GitHub"**

**Principe :** Déléguer l'authentification à un fournisseur tiers de confiance.

```
┌──────┐         ┌──────────┐         ┌──────────┐
│ User │         │  Votre   │         │  Google  │
│      │         │   App    │         │          │
└──┬───┘         └────┬─────┘         └────┬─────┘
   │                  │                    │
   │  1. Clic "Login" │                    │
   ├─────────────────>│                    │
   │                  │                    │
   │  2. Redirect vers Google              │
   │<─────────────────┼───────────────────>│
   │                  │                    │
   │  3. Login Google │                    │
   ├──────────────────┼───────────────────>│
   │                  │                    │
   │  4. Authorization code                │
   │<─────────────────┼────────────────────┤
   │                  │                    │
   │  5. Exchange code for token           │
   ├─────────────────>├───────────────────>│
   │                  │                    │
   │  6. Access granted                    │
   │<─────────────────┤                    │
```

**✅ Avantages :**
- Pas de gestion de mots de passe
- Authentification fiable et sécurisée
- Inscription ultra-rapide

**❌ Inconvénients :**
- Dépendance à un service tiers
- Moins de contrôle
- Problèmes potentiels de vie privée

---

## 1.3 Les erreurs classiques et leurs conséquences

### ❌ Erreur n°1 : Stocker les mots de passe en clair

**Le pire cauchemar de sécurité.**

```javascript
// 🔥 JAMAIS FAIRE ÇA
const user = await db.user.create({
    data: {
        email: "user@example.com",
        password: "monmotdepasse123"  // ❌ EN CLAIR !
    }
});
```

**Conséquence réelle :** En 2013, Adobe a subi une fuite de 153 millions de comptes avec des mots de passe mal chiffrés. Coût : 1 milliard de dollars en dommages.

---

### ❌ Erreur n°2 : Ne pas valider les entrées

```javascript
// 🔥 Vulnérable aux injections SQL
app.post('/login', (req, res) => {
    const { email, password } = req.body;
    // Aucune validation !
    db.query(`SELECT * FROM users WHERE email='${email}'`);
});
```

**Conséquence :** Injection SQL, accès non autorisé, suppression de données.

---

### ❌ Erreur n°3 : Pas de limite de tentatives

```javascript
// 🔥 Vulnérable au brute-force
app.post('/login', async (req, res) => {
    const user = await findUser(req.body.email);
    if (await checkPassword(req.body.password, user.hash)) {
        return res.json({ token: generateToken(user) });
    }
    return res.status(401).json({ error: "Invalid credentials" });
});
```

**Conséquence :** Un attaquant peut tester des millions de combinaisons.

**✅ Solution :** Rate limiting

```javascript
import rateLimit from 'express-rate-limit';

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,  // 15 minutes
    max: 5,  // 5 tentatives max
    message: "Trop de tentatives, réessayez dans 15 minutes"
});

app.post('/login', loginLimiter, async (req, res) => {
    // ...
});
```

---

### ❌ Erreur n°4 : Tokens JWT sans expiration

```javascript
// 🔥 Token valide pour toujours
const token = jwt.sign(
    { userId: user.id },
    SECRET_KEY
    // Pas de "expiresIn" !
);
```

**Conséquence :** Si un token est volé, il reste valide indéfiniment.

**✅ Solution :**

```javascript
const token = jwt.sign(
    { userId: user.id },
    SECRET_KEY,
    { expiresIn: '15m' }  // Expire après 15 minutes
);
```

---

### ❌ Erreur n°5 : Stocker les tokens dans localStorage

```javascript
// 🔥 Vulnérable aux attaques XSS
localStorage.setItem('token', token);
```

**Conséquence :** Un script malveillant peut voler le token.

**✅ Solution :** Cookies httpOnly

```javascript
res.cookie('token', token, {
    httpOnly: true,   // JavaScript ne peut pas y accéder
    secure: true,     // HTTPS uniquement
    sameSite: 'strict'  // Protection CSRF
});
```

---

## 1.4 Pourquoi la sécurité du login est critique

### 📊 Les chiffres qui font peur

- **81%** des violations de données sont dues à des mots de passe faibles ou volés (Verizon, 2021)
- **30 milliards** de combinaisons email/mot de passe circulent sur le dark web
- **$4.24M** : coût moyen d'une violation de données en 2021 (IBM)
- **287 jours** : temps moyen pour détecter et contenir une violation

### 🎯 Les cibles des attaquants

1. **Données personnelles** : Nom, email, adresse, téléphone
2. **Données financières** : Cartes de crédit, comptes bancaires
3. **Propriété intellectuelle** : Code source, secrets d'entreprise
4. **Réputation** : Messages privés, historique d'achat

### ⚖️ Les conséquences légales

Avec le **RGPD** en Europe et des lois similaires dans le monde :
- Amendes jusqu'à **4% du chiffre d'affaires mondial** ou **20M€**
- Obligation de notification sous **72 heures**
- Responsabilité des dirigeants engagée

**Exemple réel :** British Airways a été condamnée à une amende de 20 millions £ après une fuite de données en 2018.

---

## 1.5 Les principes fondamentaux d'une bonne authentification

### 🔒 Principe 1 : Defense in Depth (Défense en profondeur)

Ne jamais se reposer sur une seule mesure de sécurité.

```
Couche 1 : HTTPS obligatoire
Couche 2 : Validation des entrées
Couche 3 : Rate limiting
Couche 4 : Hash sécurisé (Argon2)
Couche 5 : 2FA pour actions sensibles
Couche 6 : Monitoring et alertes
```

### 🔒 Principe 2 : Least Privilege (Moindre privilège)

Donner uniquement les permissions nécessaires.

```javascript
// ✅ Token avec permissions minimales
const token = jwt.sign({
    userId: user.id,
    role: 'user',  // Pas 'admin' par défaut
    permissions: ['read:profile', 'write:profile']
}, SECRET);
```

### 🔒 Principe 3 : Fail Secure (Échouer de manière sécurisée)

En cas d'erreur, refuser l'accès par défaut.

```javascript
function checkPermission(user, resource) {
    try {
        return user.permissions.includes(resource);
    } catch (error) {
        // En cas d'erreur, refuser par défaut
        return false;  // ✅
        // return true; // ❌ DANGEREUX
    }
}
```

### 🔒 Principe 4 : Zero Trust

Ne jamais faire confiance, toujours vérifier.

```javascript
// ✅ Vérifier le token à chaque requête
app.get('/api/data', verifyToken, (req, res) => {
    // Même si le token est valide, vérifier les permissions
    if (!req.user.hasPermission('read:data')) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    // ...
});
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. L'authentification a évolué du stockage en clair aux systèmes cryptographiques modernes
2. Il existe plusieurs types d'authentification (password, session, token, 2FA, biométrie, OAuth)
3. Les erreurs courantes peuvent coûter très cher (données, réputation, amendes)
4. La sécurité du login est critique et soumise à des obligations légales
5. Appliquer les principes de défense en profondeur, moindre privilège, fail secure et zero trust

---

## 🎯 Quiz du chapitre

**Question 1 :** Quelle est la principale différence entre l'authentification par session et par token ?

<details>
<summary>Voir la réponse</summary>

**Réponse :** L'authentification par session stocke l'état côté serveur (stateful), tandis que l'authentification par token est stateless (pas de stockage serveur, toutes les infos sont dans le token signé).
</details>

**Question 2 :** Pourquoi ne faut-il JAMAIS stocker un token JWT dans localStorage ?

<details>
<summary>Voir la réponse</summary>

**Réponse :** Parce que JavaScript peut accéder au localStorage, ce qui rend l'application vulnérable aux attaques XSS (Cross-Site Scripting). Un script malveillant injecté pourrait voler le token. Solution : utiliser des cookies httpOnly.
</details>

**Question 3 :** Quel est le coût moyen d'une violation de données en 2021 selon IBM ?

<details>
<summary>Voir la réponse</summary>

**Réponse :** $4.24 millions en moyenne.
</details>

---

## 🚀 Exercice pratique

**Mission :** Analyser un système de login vulnérable et identifier les failles.

```javascript
// Code à analyser
const express = require('express');
const app = express();

let users = [
    { id: 1, email: "admin@site.com", password: "admin123" }
];

app.post('/register', (req, res) => {
    const { email, password } = req.body;
    users.push({ id: users.length + 1, email, password });
    res.json({ message: "User created" });
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;
    const user = users.find(u => u.email === email && u.password === password);
    if (user) {
        res.json({ user });
    } else {
        res.status(401).json({ error: "Invalid credentials" });
    }
});

app.listen(3000);
```

**Trouvez au moins 5 problèmes de sécurité !**

<details>
<summary>Voir les réponses</summary>

**Problèmes identifiés :**

1. ❌ Mots de passe stockés en clair
2. ❌ Pas de validation des entrées
3. ❌ Pas de rate limiting (vulnérable au brute-force)
4. ❌ Données sensibles renvoyées (y compris le mot de passe)
5. ❌ Pas de token/session pour maintenir l'authentification
6. ❌ Stockage en mémoire (données perdues au redémarrage)
7. ❌ Pas d'HTTPS imposé
8. ❌ Pas de vérification de force du mot de passe
</details>

---

**Prochaine étape :** [Chapitre 2 - Architecture générale d'un système d'authentification](./chapitre-2-architecture-generale.md)

