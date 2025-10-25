# Chapitre 9 : Comprendre la cryptographie appliquée au login

## 📋 Dans ce chapitre

- Les trois piliers : hashing, chiffrement, signature
- JWT vs JWE : quand utiliser quoi
- Cryptographie symétrique et asymétrique
- Implémentation pratique
- Erreurs courantes et mythes

---

## 9.1 Les trois piliers de la cryptographie

### 9.1.1 Hashing (Empreinte)

**But :** Vérifier l'intégrité sans révéler le contenu.

```
┌─────────────┐
│  "password" │
└──────┬──────┘
       │
       │ Fonction de hashing (SHA-256, bcrypt...)
       ▼
┌──────────────────────────────────────────────────────┐
│ 5e884898da28047151d0e56f8dc6292773603d0d6aabbdd...  │
│           (Empreinte de taille fixe)                 │
└──────────────────────────────────────────────────────┘

Propriétés :
✓ À sens unique (impossible de retrouver "password")
✓ Déterministe (même input = même hash)
✓ Résistant aux collisions
✓ Avalanche effect (petit changement → hash très différent)
```

**Utilisations :**
- Stocker les mots de passe
- Vérifier l'intégrité de fichiers
- Signatures numériques

**Algorithmes :**
```typescript
// ❌ Trop rapides (dangereux pour les passwords)
MD5, SHA-1, SHA-256, SHA-512

// ✅ Conçus pour les passwords (lents intentionnellement)
bcrypt, Argon2, scrypt, PBKDF2
```

---

### 9.1.2 Chiffrement (Encryption)

**But :** Protéger la confidentialité, réversible.

```
┌─────────────┐
│  "message"  │
└──────┬──────┘
       │
       │ Chiffrement avec clé
       ▼
┌──────────────────────────────┐
│ "X8@#kL9p..." (chiffré)      │
└──────┬───────────────────────┘
       │
       │ Déchiffrement avec clé
       ▼
┌─────────────┐
│  "message"  │  (récupéré)
└─────────────┘
```

**Types :**

**Chiffrement symétrique** (même clé pour chiffrer/déchiffrer)
```typescript
import crypto from 'crypto';

const algorithm = 'aes-256-gcm';
const key = crypto.randomBytes(32);  // 256 bits
const iv = crypto.randomBytes(16);   // Initialization vector

function encrypt(text: string): { encrypted: string, tag: string } {
    const cipher = crypto.createCipheriv(algorithm, key, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const tag = cipher.getAuthTag();
    
    return {
        encrypted,
        tag: tag.toString('hex')
    };
}

function decrypt(encrypted: string, tag: string): string {
    const decipher = crypto.createDecipheriv(algorithm, key, iv);
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
}

// Test
const { encrypted, tag } = encrypt('My secret message');
console.log('Encrypted:', encrypted);

const decrypted = decrypt(encrypted, tag);
console.log('Decrypted:', decrypted);  // "My secret message"
```

**Chiffrement asymétrique** (clé publique + clé privée)
```typescript
import crypto from 'crypto';

// Générer une paire de clés RSA
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
});

function encryptAsymmetric(text: string): string {
    const encrypted = crypto.publicEncrypt(
        {
            key: publicKey,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        },
        Buffer.from(text)
    );
    
    return encrypted.toString('base64');
}

function decryptAsymmetric(encrypted: string): string {
    const decrypted = crypto.privateDecrypt(
        {
            key: privateKey,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        },
        Buffer.from(encrypted, 'base64')
    );
    
    return decrypted.toString('utf8');
}

// Test
const encrypted = encryptAsymmetric('Secret data');
console.log('Encrypted:', encrypted);

const decrypted = decryptAsymmetric(encrypted);
console.log('Decrypted:', decrypted);  // "Secret data"
```

**Comparaison :**

| | Symétrique | Asymétrique |
|---|------------|-------------|
| **Clés** | 1 seule clé | 2 clés (publique/privée) |
| **Vitesse** | 🟢 Très rapide | 🟠 Plus lent |
| **Taille de données** | 🟢 Illimitée | 🟠 Limitée (quelques KB) |
| **Usage** | Chiffrer gros volumes | Échanger des clés, signatures |
| **Exemples** | AES, ChaCha20 | RSA, ECDSA |

---

### 9.1.3 Signature numérique

**But :** Prouver l'authenticité et l'intégrité.

```
┌─────────────┐
│  "message"  │
└──────┬──────┘
       │
       │ Hash (SHA-256)
       ▼
┌──────────────┐
│  hash        │
└──────┬───────┘
       │
       │ Chiffrer avec clé privée
       ▼
┌──────────────┐
│  signature   │
└──────────────┘

Vérification :
┌──────────────┐      ┌──────────────┐
│  "message"   │      │  signature   │
└──────┬───────┘      └──────┬───────┘
       │                     │
       │ Hash                │ Déchiffrer avec clé publique
       ▼                     ▼
┌──────────────┐      ┌──────────────┐
│  hash A      │  ==? │  hash B      │
└──────────────┘      └──────────────┘
       │                     │
       └─────────┬───────────┘
                 ▼
           Signature valide !
```

**Implémentation :**

```typescript
import crypto from 'crypto';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
});

function sign(message: string): string {
    const signer = crypto.createSign('SHA256');
    signer.update(message);
    signer.end();
    
    const signature = signer.sign(privateKey);
    return signature.toString('base64');
}

function verify(message: string, signature: string): boolean {
    const verifier = crypto.createVerify('SHA256');
    verifier.update(message);
    verifier.end();
    
    return verifier.verify(publicKey, Buffer.from(signature, 'base64'));
}

// Test
const message = 'Important message';
const signature = sign(message);

console.log('Valid:', verify(message, signature));  // true
console.log('Valid:', verify('Modified message', signature));  // false
```

---

## 9.2 JWT : JSON Web Token

### 9.2.1 Anatomie d'un JWT

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMjMiLCJyb2xlIjoiYWRtaW4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c
└──────────────┬──────────────┘ └─────────────────┬─────────────────┘ └──────────────────┬──────────────────┘
           Header                            Payload                                Signature
        (Base64 URL)                      (Base64 URL)                          (HMAC SHA-256)
```

**Décodé :**

```json
// Header
{
  "alg": "HS256",
  "typ": "JWT"
}

// Payload
{
  "userId": "123",
  "role": "admin",
  "iat": 1609459200,  // Issued at
  "exp": 1609462800   // Expiration
}

// Signature
HMACSHA256(
  base64UrlEncode(header) + "." + base64UrlEncode(payload),
  secret
)
```

### 9.2.2 Génération et vérification JWT

```typescript
import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET!;

interface Payload {
    userId: string;
    email: string;
    role: string;
}

/**
 * Générer un JWT
 */
function generateJWT(payload: Payload, expiresIn: string = '15m'): string {
    return jwt.sign(payload, SECRET, {
        expiresIn,
        issuer: 'my-auth-service',
        audience: 'my-api',
        algorithm: 'HS256'
    });
}

/**
 * Vérifier un JWT
 */
function verifyJWT(token: string): Payload {
    try {
        const decoded = jwt.verify(token, SECRET, {
            issuer: 'my-auth-service',
            audience: 'my-api',
            algorithms: ['HS256']
        }) as Payload;
        
        return decoded;
    } catch (error) {
        if (error instanceof jwt.TokenExpiredError) {
            throw new Error('Token expired');
        }
        if (error instanceof jwt.JsonWebTokenError) {
            throw new Error('Invalid token');
        }
        throw error;
    }
}

// Test
const token = generateJWT({
    userId: '123',
    email: 'user@example.com',
    role: 'admin'
});

console.log('Token:', token);

const payload = verifyJWT(token);
console.log('Payload:', payload);
```

### 9.2.3 JWT : Avantages et inconvénients

**✅ Avantages :**
- **Stateless** : Pas de stockage serveur nécessaire
- **Scalable** : Fonctionne parfaitement en microservices
- **Cross-domain** : Peut être utilisé entre domaines différents
- **Auto-contenu** : Toutes les infos sont dans le token

**❌ Inconvénients :**
- **Taille** : Plus gros qu'un simple session ID
- **Révocation difficile** : Impossible de "tuer" un token avant expiration
- **Sécurité** : Si le secret est compromis, tous les tokens sont invalides
- **Données sensibles** : Le payload est lisible (base64, pas chiffré)

**⚠️ Erreurs courantes :**

```typescript
// ❌ NE PAS mettre de données sensibles dans le payload
const token = jwt.sign({
    userId: '123',
    password: 'secret123',  // ❌ DANGER !
    creditCard: '1234-5678'  // ❌ DANGER !
}, SECRET);

// ✅ Bon : uniquement des infos non sensibles
const token = jwt.sign({
    userId: '123',
    role: 'user',
    email: 'user@example.com'
}, SECRET);
```

---

## 9.3 JWE : JSON Web Encryption

### 9.3.1 JWT vs JWE

```
┌────────────────────────────────────────────────────┐
│                       JWT                          │
│  Header.Payload.Signature                          │
│                                                    │
│  ✓ Signé (intégrité)                              │
│  ✗ Pas chiffré (payload lisible en base64)       │
└────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────┐
│                       JWE                          │
│  Header.EncryptedKey.IV.Ciphertext.AuthTag         │
│                                                    │
│  ✓ Chiffré (confidentialité)                      │
│  ✓ Intégrité garantie                             │
│  ✗ Plus lourd et plus lent                        │
└────────────────────────────────────────────────────┘
```

### 9.3.2 Quand utiliser JWE ?

**Utilisez JWE si :**
- Le token contient des données sensibles
- Le token transite par des canaux non sécurisés
- Vous avez besoin de confidentialité stricte

**Utilisez JWT si :**
- Les données ne sont pas sensibles (userId, role...)
- Le token transite via HTTPS (déjà chiffré au niveau transport)
- Performance prioritaire

### 9.3.3 Implémentation JWE

```typescript
import jose from 'jose';

const SECRET_KEY = new TextEncoder().encode(process.env.ENCRYPTION_KEY!);

/**
 * Créer un JWE
 */
async function createJWE(payload: any): Promise<string> {
    const jwe = await new jose.EncryptJWT(payload)
        .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
        .setIssuedAt()
        .setExpirationTime('15m')
        .encrypt(SECRET_KEY);
    
    return jwe;
}

/**
 * Déchiffrer et vérifier un JWE
 */
async function verifyJWE(jwe: string): Promise<any> {
    try {
        const { payload } = await jose.jwtDecrypt(jwe, SECRET_KEY);
        return payload;
    } catch (error) {
        throw new Error('Invalid or expired JWE');
    }
}

// Test
const jwe = await createJWE({
    userId: '123',
    secretData: 'Very sensitive information'
});

console.log('JWE:', jwe);  // Totalement illisible

const payload = await verifyJWE(jwe);
console.log('Payload:', payload);  // Données déchiffrées
```

---

## 9.4 Cryptographie dans l'authentification

### 9.4.1 Flow complet avec cryptographie

```
┌─────────────────────────────────────────────────────┐
│               1. INSCRIPTION                        │
│                                                     │
│  Password ──[bcrypt]──> Hash stocké en DB          │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│               2. CONNEXION                          │
│                                                     │
│  Password ──[bcrypt]──> Comparaison avec hash      │
│  Si valide ──[JWT]──> Token signé                  │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│               3. REQUÊTE AUTHENTIFIÉE               │
│                                                     │
│  Token ──[JWT verify]──> Signature valide ?        │
│  Si valide ──> Accès autorisé                      │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│               4. RESET PASSWORD                     │
│                                                     │
│  Email ──[crypto.randomBytes]──> Token unique      │
│  Token ──[Hash]──> Stocké en DB                    │
│  Lien envoyé ──[HTTPS]──> Email utilisateur       │
└─────────────────────────────────────────────────────┘
```

### 9.4.2 Génération de tokens sécurisés

```typescript
import crypto from 'crypto';

/**
 * Générer un token aléatoire sécurisé
 */
function generateSecureToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
}

/**
 * Générer un token avec expiration
 */
function generateTimedToken(): { token: string, expires: Date } {
    const token = generateSecureToken(32);
    const expires = new Date(Date.now() + 60 * 60 * 1000);  // 1 heure
    
    return { token, expires };
}

/**
 * Générer un code numérique (pour 2FA, SMS, etc.)
 */
function generateNumericCode(length: number = 6): string {
    const max = Math.pow(10, length) - 1;
    const min = Math.pow(10, length - 1);
    const code = Math.floor(Math.random() * (max - min + 1)) + min;
    
    return code.toString();
}

// Tests
console.log('Token:', generateSecureToken());
// "a3f5d8e9c2b1a4f6e8d9c2b1a3f5d8e9..."

console.log('Code:', generateNumericCode(6));
// "384729"
```

### 9.4.3 Chiffrer des données sensibles en base

```typescript
import crypto from 'crypto';

const ENCRYPTION_KEY = Buffer.from(process.env.ENCRYPTION_KEY!, 'hex');
const ALGORITHM = 'aes-256-gcm';

/**
 * Chiffrer une donnée sensible
 */
function encryptSensitiveData(text: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    // Format : iv:authTag:encrypted
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Déchiffrer une donnée sensible
 */
function decryptSensitiveData(encrypted: string): string {
    const parts = encrypted.split(':');
    const iv = Buffer.from(parts[0], 'hex');
    const authTag = Buffer.from(parts[1], 'hex');
    const encryptedText = parts[2];
    
    const decipher = crypto.createDecipheriv(ALGORITHM, ENCRYPTION_KEY, iv);
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
}

// Utilisation pour stocker un numéro de carte
const creditCard = '1234-5678-9012-3456';
const encrypted = encryptSensitiveData(creditCard);

// Stocker 'encrypted' en base de données
await prisma.user.update({
    where: { id: userId },
    data: { encryptedCreditCard: encrypted }
});

// Récupérer et déchiffrer
const user = await prisma.user.findUnique({ where: { id: userId } });
const decrypted = decryptSensitiveData(user.encryptedCreditCard);
console.log(decrypted);  // "1234-5678-9012-3456"
```

---

## 9.5 Mythes et erreurs courantes

### ❌ Mythe 1 : "Base64 est du chiffrement"

```typescript
// ❌ Base64 N'EST PAS du chiffrement !
const password = 'secret123';
const encoded = Buffer.from(password).toString('base64');
console.log(encoded);  // "c2VjcmV0MTIz"

// N'importe qui peut décoder !
const decoded = Buffer.from(encoded, 'base64').toString('utf8');
console.log(decoded);  // "secret123"
```

**Base64 = Encodage, PAS chiffrement !**

---

### ❌ Mythe 2 : "HTTPS suffit, pas besoin de chiffrer"

**Faux !** HTTPS protège en transit, mais pas :
- En base de données (si compromise)
- Dans les logs
- Dans les backups
- En mémoire serveur

**✅ Défense en profondeur :** HTTPS + chiffrement application + chiffrement DB

---

### ❌ Mythe 3 : "Un hash fort suffit pour les passwords"

```typescript
// ❌ SHA-256 seul = DANGEREUX
const hash = crypto.createHash('sha256').update('password').digest('hex');

// Trop rapide : 1 milliard de hash/seconde sur GPU
// Rainbow tables existent
```

**✅ Solution :** bcrypt/Argon2 (lent intentionnellement + salt automatique)

---

### ❌ Mythe 4 : "On peut hasher un JWT"

```typescript
// ❌ Ça n'a pas de sens
const jwt = generateJWT({ userId: '123' });
const hashed = crypto.createHash('sha256').update(jwt).digest('hex');

// Le JWT est déjà signé !
// Le hasher empêche de le vérifier
```

**JWT = déjà sécurisé par signature**

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Hashing** : à sens unique, pour les passwords et l'intégrité
2. **Chiffrement** : réversible, pour la confidentialité
3. **Signature** : prouver l'authenticité et l'intégrité
4. **JWT** : signé (intégrité) mais payload lisible
5. **JWE** : chiffré (confidentialité) mais plus lourd
6. **Base64 ≠ Chiffrement** !
7. **Défense en profondeur** : plusieurs couches de sécurité

---

## 🎯 Quiz du chapitre

**Question 1 :** Pourquoi ne peut-on pas "déchiffrer" un hash ?

<details>
<summary>Voir la réponse</summary>

Le hashing est une fonction à sens unique : l'information est perdue lors du processus. On peut seulement comparer deux hash (le hash du password fourni avec le hash stocké).
</details>

**Question 2 :** Dans quel cas utiliser JWE plutôt que JWT ?

<details>
<summary>Voir la réponse</summary>

Quand le token contient des données vraiment sensibles (numéro de carte, données médicales...) et que vous ne pouvez pas vous fier uniquement à HTTPS. Sinon, JWT suffit.
</details>

---

**Prochaine étape :** [Chapitre 10 - Prévention des attaques](./chapitre-10-prevention-attaques.md)

