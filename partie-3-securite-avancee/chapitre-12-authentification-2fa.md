# Chapitre 12 : Authentification à deux facteurs (2FA)

## 📋 Dans ce chapitre

- TOTP (Time-based One-Time Password)
- SMS et Email OTP
- Hardware keys (WebAuthn, FIDO2)
- Codes de secours (backup codes)
- Implémentation complète

---

## 12.1 Introduction au 2FA

### 12.1.1 Les trois facteurs d'authentification

```
┌──────────────────────────────────────────────────────┐
│  1. Ce que vous SAVEZ                                │
│     → Mot de passe, PIN, réponse secrète            │
└──────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────┐
│  2. Ce que vous POSSÉDEZ                             │
│     → Téléphone, clé hardware, carte à puce         │
└──────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────┐
│  3. Ce que vous ÊTES                                 │
│     → Empreinte digitale, reconnaissance faciale     │
└──────────────────────────────────────────────────────┘

2FA = Combiner AU MOINS 2 facteurs différents
```

### 12.1.2 Schéma Prisma pour le 2FA

```prisma
model User {
  id    String @id @default(uuid())
  email String @unique
  passwordHash String @map("password_hash")
  
  // 2FA
  twoFactorEnabled Boolean @default(false) @map("two_factor_enabled")
  twoFactorSecret  String? @map("two_factor_secret")  // Secret TOTP chiffré
  backupCodes      String[] @default([]) @map("backup_codes")  // Codes de secours hashés
  
  // Historique 2FA
  lastTwoFactorAt  DateTime? @map("last_two_factor_at")
  
  @@map("users")
}
```

---

## 12.2 TOTP (Time-based One-Time Password)

### 12.2.1 Principe de TOTP

```
Secret partagé (généré à l'inscription)
         │
         ├───────────────────────────────────────┐
         │                                       │
         ▼                                       ▼
   ┌──────────┐                           ┌──────────┐
   │  Serveur │                           │   App    │
   │          │                           │ (Google  │
   │          │                           │  Auth)   │
   └─────┬────┘                           └─────┬────┘
         │                                      │
         │ HMAC(Secret + Timestamp)             │ HMAC(Secret + Timestamp)
         ▼                                      ▼
      384729 ◄─────── Comparaison ──────────► 384729
                      (même code !)
```

### 12.2.2 Implémentation serveur

```typescript
// services/totp.service.ts
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import { encryptSensitiveData, decryptSensitiveData } from '../utils/crypto';

export class TOTPService {
    /**
     * Générer un secret TOTP pour un utilisateur
     */
    static generateSecret(email: string): {
        secret: string;
        otpauth_url: string;
    } {
        const secret = speakeasy.generateSecret({
            name: `MyApp (${email})`,
            issuer: 'MyApp',
            length: 32
        });
        
        return {
            secret: secret.base32,
            otpauth_url: secret.otpauth_url!
        };
    }
    
    /**
     * Générer un QR code pour scanner avec Google Authenticator
     */
    static async generateQRCode(otpauthUrl: string): Promise<string> {
        const qrCodeDataURL = await QRCode.toDataURL(otpauthUrl);
        return qrCodeDataURL;
    }
    
    /**
     * Vérifier un code TOTP
     */
    static verify(
        secret: string,
        token: string,
        window: number = 1  // Tolérance ±30 secondes
    ): boolean {
        return speakeasy.totp.verify({
            secret,
            encoding: 'base32',
            token,
            window  // Accepte les codes valides dans la fenêtre de temps
        });
    }
    
    /**
     * Générer des codes de secours
     */
    static generateBackupCodes(count: number = 10): string[] {
        const codes: string[] = [];
        
        for (let i = 0; i < count; i++) {
            // Format : XXXX-XXXX
            const code = crypto.randomBytes(4).toString('hex').toUpperCase();
            const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
            codes.push(formatted);
        }
        
        return codes;
    }
    
    /**
     * Hasher les backup codes pour stockage sécurisé
     */
    static async hashBackupCodes(codes: string[]): Promise<string[]> {
        return Promise.all(
            codes.map(code => bcrypt.hash(code, 12))
        );
    }
}
```

### 12.2.3 Endpoints d'activation 2FA

```typescript
// controllers/twoFactor.controller.ts
export const twoFactorController = {
    /**
     * Étape 1 : Générer un secret et un QR code
     */
    async setup(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            const user = await prisma.user.findUnique({ where: { id: userId } });
            
            if (user.twoFactorEnabled) {
                return res.status(400).json({ error: '2FA already enabled' });
            }
            
            // Générer le secret
            const { secret, otpauth_url } = TOTPService.generateSecret(user.email);
            
            // Générer le QR code
            const qrCode = await TOTPService.generateQRCode(otpauth_url);
            
            // Stocker temporairement le secret (pas encore activé)
            await prisma.user.update({
                where: { id: userId },
                data: {
                    twoFactorSecret: encryptSensitiveData(secret),
                }
            });
            
            res.json({
                secret,      // À afficher à l'utilisateur (backup manuel)
                qrCode,      // Image QR code
                message: 'Scan the QR code with Google Authenticator'
            });
        } catch (error) {
            res.status(500).json({ error: 'Failed to setup 2FA' });
        }
    },
    
    /**
     * Étape 2 : Vérifier le code et activer le 2FA
     */
    async enable(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            const { token } = req.body;
            
            const user = await prisma.user.findUnique({ where: { id: userId } });
            
            if (!user.twoFactorSecret) {
                return res.status(400).json({ error: 'Setup 2FA first' });
            }
            
            // Déchiffrer le secret
            const secret = decryptSensitiveData(user.twoFactorSecret);
            
            // Vérifier le code
            const isValid = TOTPService.verify(secret, token);
            
            if (!isValid) {
                return res.status(400).json({ error: 'Invalid code' });
            }
            
            // Générer des codes de secours
            const backupCodes = TOTPService.generateBackupCodes(10);
            const hashedBackupCodes = await TOTPService.hashBackupCodes(backupCodes);
            
            // Activer le 2FA
            await prisma.user.update({
                where: { id: userId },
                data: {
                    twoFactorEnabled: true,
                    backupCodes: hashedBackupCodes
                }
            });
            
            res.json({
                message: '2FA enabled successfully',
                backupCodes  // ⚠️ À afficher UNE SEULE FOIS
            });
        } catch (error) {
            res.status(500).json({ error: 'Failed to enable 2FA' });
        }
    },
    
    /**
     * Désactiver le 2FA
     */
    async disable(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            const { password } = req.body;
            
            // Vérifier le mot de passe avant de désactiver
            const user = await prisma.user.findUnique({ where: { id: userId } });
            const isValidPassword = await bcrypt.compare(password, user.passwordHash);
            
            if (!isValidPassword) {
                return res.status(401).json({ error: 'Invalid password' });
            }
            
            // Désactiver
            await prisma.user.update({
                where: { id: userId },
                data: {
                    twoFactorEnabled: false,
                    twoFactorSecret: null,
                    backupCodes: []
                }
            });
            
            res.json({ message: '2FA disabled successfully' });
        } catch (error) {
            res.status(500).json({ error: 'Failed to disable 2FA' });
        }
    }
};
```

### 12.2.4 Login avec 2FA

```typescript
// controllers/auth.controller.ts
export const authController = {
    async login(req: Request, res: Response) {
        const { email, password, twoFactorCode } = req.body;
        
        // 1. Vérifier email/password
        const user = await authService.login(email, password);
        
        // 2. Si 2FA activé, vérifier le code
        if (user.twoFactorEnabled) {
            if (!twoFactorCode) {
                // Premier step : password OK, demander le code 2FA
                return res.status(200).json({
                    requiresTwoFactor: true,
                    message: 'Please provide your 2FA code'
                });
            }
            
            // Déchiffrer le secret
            const secret = decryptSensitiveData(user.twoFactorSecret!);
            
            // Vérifier le code TOTP
            const isValidTOTP = TOTPService.verify(secret, twoFactorCode);
            
            if (!isValidTOTP) {
                // Vérifier si c'est un backup code
                const isValidBackup = await this.verifyBackupCode(
                    user.id,
                    twoFactorCode
                );
                
                if (!isValidBackup) {
                    return res.status(401).json({ error: 'Invalid 2FA code' });
                }
            }
            
            // Mettre à jour le timestamp
            await prisma.user.update({
                where: { id: user.id },
                data: { lastTwoFactorAt: new Date() }
            });
        }
        
        // 3. Générer les tokens et se connecter
        const accessToken = generateToken(user);
        const refreshToken = await generateRefreshToken(user.id);
        
        res.cookie('refreshToken', refreshToken, { ... });
        res.json({ accessToken, user });
    },
    
    /**
     * Vérifier un backup code
     */
    async verifyBackupCode(userId: string, code: string): Promise<boolean> {
        const user = await prisma.user.findUnique({ where: { id: userId } });
        
        // Comparer avec les codes hashés
        for (const hashedCode of user.backupCodes) {
            const isMatch = await bcrypt.compare(code, hashedCode);
            
            if (isMatch) {
                // ⚠️ Supprimer le code utilisé (usage unique)
                await prisma.user.update({
                    where: { id: userId },
                    data: {
                        backupCodes: user.backupCodes.filter(c => c !== hashedCode)
                    }
                });
                
                return true;
            }
        }
        
        return false;
    }
};
```

---

## 12.3 SMS et Email OTP

### 12.3.1 Implémentation OTP par email

```typescript
// services/otp.service.ts
import crypto from 'crypto';

export class OTPService {
    /**
     * Générer un code OTP
     */
    static generate(length: number = 6): string {
        const max = Math.pow(10, length) - 1;
        const min = Math.pow(10, length - 1);
        return Math.floor(Math.random() * (max - min + 1) + min).toString();
    }
    
    /**
     * Stocker un OTP en base
     */
    static async store(userId: string, code: string): Promise<void> {
        const hashedCode = await bcrypt.hash(code, 12);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);  // 10 minutes
        
        await prisma.oTPCode.create({
            data: {
                userId,
                code: hashedCode,
                expiresAt,
                type: 'EMAIL'
            }
        });
    }
    
    /**
     * Vérifier un OTP
     */
    static async verify(userId: string, code: string): Promise<boolean> {
        const otpRecord = await prisma.oTPCode.findFirst({
            where: {
                userId,
                type: 'EMAIL',
                expiresAt: { gt: new Date() },
                usedAt: null
            },
            orderBy: { createdAt: 'desc' }
        });
        
        if (!otpRecord) {
            return false;
        }
        
        const isValid = await bcrypt.compare(code, otpRecord.code);
        
        if (isValid) {
            // Marquer comme utilisé
            await prisma.oTPCode.update({
                where: { id: otpRecord.id },
                data: { usedAt: new Date() }
            });
        }
        
        return isValid;
    }
}

// Controller
export const authController = {
    async sendEmailOTP(req: Request, res: Response) {
        const { email } = req.body;
        
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
            // Ne pas révéler si l'email existe
            return res.json({ message: 'If the email exists, a code has been sent' });
        }
        
        // Générer et stocker le code
        const code = OTPService.generate(6);
        await OTPService.store(user.id, code);
        
        // Envoyer par email
        await emailService.sendOTP(user.email, code);
        
        res.json({ message: 'OTP sent to your email' });
    }
};
```

### 12.3.2 ⚠️ SMS OTP : Limitations

**Problèmes de sécurité :**
- **SIM swapping** : L'attaquant transfère le numéro vers sa propre SIM
- **SS7 attacks** : Interception des SMS au niveau réseau
- **Phishing** : L'utilisateur donne le code à un faux site

**💡 Recommandation :** Préférer TOTP (apps) ou WebAuthn. SMS en dernier recours.

---

## 12.4 WebAuthn et Hardware Keys

### 12.4.1 Qu'est-ce que WebAuthn ?

**Standard W3C** pour l'authentification sans mot de passe avec :
- Clés hardware (YubiKey, Titan Key...)
- Biométrie (Touch ID, Face ID, Windows Hello...)

### 12.4.2 Implémentation basique

```typescript
// Frontend : Enregistrement
async function registerWebAuthn() {
    // 1. Obtenir un challenge depuis le serveur
    const { challenge, user } = await fetch('/api/webauthn/register/start').then(r => r.json());
    
    // 2. Créer une credential
    const credential = await navigator.credentials.create({
        publicKey: {
            challenge: Uint8Array.from(challenge, c => c.charCodeAt(0)),
            rp: { name: "MyApp" },
            user: {
                id: Uint8Array.from(user.id, c => c.charCodeAt(0)),
                name: user.email,
                displayName: user.name
            },
            pubKeyCredParams: [
                { alg: -7, type: "public-key" },  // ES256
                { alg: -257, type: "public-key" }  // RS256
            ],
            authenticatorSelection: {
                authenticatorAttachment: "cross-platform",  // Hardware key
                userVerification: "preferred"
            },
            timeout: 60000
        }
    });
    
    // 3. Envoyer la credential au serveur
    await fetch('/api/webauthn/register/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential })
    });
}

// Frontend : Authentification
async function authenticateWebAuthn() {
    // 1. Obtenir un challenge
    const { challenge, allowCredentials } = await fetch('/api/webauthn/login/start').then(r => r.json());
    
    // 2. Demander l'authentification
    const assertion = await navigator.credentials.get({
        publicKey: {
            challenge: Uint8Array.from(challenge, c => c.charCodeAt(0)),
            allowCredentials,
            timeout: 60000
        }
    });
    
    // 3. Envoyer au serveur
    const response = await fetch('/api/webauthn/login/finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assertion })
    });
    
    const { token } = await response.json();
    // Connecté !
}
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **2FA = Sécurité renforcée** (combiner 2 facteurs différents)
2. **TOTP** : Le plus recommandé (Google Authenticator, Authy...)
3. **Backup codes** : Obligatoires (en cas de perte du téléphone)
4. **SMS OTP** : À éviter si possible (vulnérable SIM swapping)
5. **WebAuthn** : L'avenir (hardware keys + biométrie)
6. **Usage unique** : Backup codes sont détruits après utilisation

---

## 🎯 Quiz du chapitre

**Question 1 :** Pourquoi TOTP est-il meilleur que SMS OTP ?

<details>
<summary>Voir la réponse</summary>

TOTP n'est pas vulnérable au SIM swapping ni aux interceptions réseau. Le secret reste sur l'appareil de l'utilisateur et n'est jamais transmis.
</details>

**Question 2 :** Que faire si un utilisateur perd son téléphone avec Google Authenticator ?

<details>
<summary>Voir la réponse</summary>

Utiliser les backup codes générés lors de l'activation du 2FA. C'est pourquoi il est critique de les sauvegarder dans un endroit sûr.
</details>

---

**Prochaine étape :** [Chapitre 13 - OAuth 2.0 et OpenID Connect](./chapitre-13-oauth-openid.md)

