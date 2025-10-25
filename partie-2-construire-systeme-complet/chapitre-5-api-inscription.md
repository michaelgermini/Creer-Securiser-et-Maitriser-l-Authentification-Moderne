# Chapitre 5 : API d'inscription (Register)

## 📋 Dans ce chapitre

- Conception d'une API d'inscription sécurisée
- Validation et normalisation des données
- Erreurs à éviter absolument
- Implémentation complète avec Express et Prisma
- Tests et sécurisation

---

## 5.1 Flux d'inscription complet

### 5.1.1 Vue d'ensemble

```
┌─────────┐                ┌──────────┐               ┌──────────┐
│ Client  │                │ Backend  │               │    DB    │
└────┬────┘                └─────┬────┘               └─────┬────┘
     │                           │                          │
     │ POST /api/auth/register   │                          │
     │ {email, password, name}   │                          │
     ├──────────────────────────>│                          │
     │                           │                          │
     │                           │ 1. Valider format email  │
     │                           │    et force mot de passe │
     │                           │                          │
     │                           │ 2. Normaliser les données│
     │                           │    (lowercase email...)  │
     │                           │                          │
     │                           │ 3. Vérifier que l'email  │
     │                           │    n'existe pas déjà     │
     │                           ├─────────────────────────>│
     │                           │<─────────────────────────┤
     │                           │                          │
     │                           │ 4. Hasher le mot de passe│
     │                           │    (Argon2/bcrypt)       │
     │                           │                          │
     │                           │ 5. Créer l'utilisateur   │
     │                           ├─────────────────────────>│
     │                           │<─────────────────────────┤
     │                           │                          │
     │                           │ 6. Générer token email   │
     │                           │    verification          │
     │                           │                          │
     │                           │ 7. Envoyer email         │
     │                           │                          │
     │                           │ 8. Générer JWT/session   │
     │                           │                          │
     │ 201 Created               │                          │
     │ Set-Cookie: token=...     │                          │
     │ {user: {...}}             │                          │
     │<──────────────────────────┤                          │
```

---

## 5.2 Validation des données

### 5.2.1 Pourquoi valider ?

**Protection multi-couches :**

```
┌───────────────────────────────────────┐
│  Frontend Validation (UX)             │  ← Rapide, feedback utilisateur
└───────────────────────────────────────┘
              ↓
┌───────────────────────────────────────┐
│  Backend Validation (SÉCURITÉ)        │  ← Obligatoire, source de vérité
└───────────────────────────────────────┘
              ↓
┌───────────────────────────────────────┐
│  Database Constraints (Intégrité)     │  ← Dernier filet de sécurité
└───────────────────────────────────────┘
```

**❌ NE JAMAIS** faire confiance aux données du client !

### 5.2.2 Validation avec Zod

**Installation :**

```bash
npm install zod
```

**Schéma de validation :**

```typescript
// validators/auth.validator.ts
import { z } from 'zod';

export const registerSchema = z.object({
    email: z
        .string()
        .email('Invalid email format')
        .toLowerCase()
        .trim(),
    
    password: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password too long (max 128 characters)')
        .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
        .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
        .regex(/[0-9]/, 'Password must contain at least one number')
        .regex(/[^a-zA-Z0-9]/, 'Password must contain at least one special character'),
    
    name: z
        .string()
        .min(2, 'Name must be at least 2 characters')
        .max(100, 'Name too long (max 100 characters)')
        .trim(),
    
    // Optionnel : accepter les conditions
    termsAccepted: z
        .boolean()
        .refine(val => val === true, 'You must accept the terms and conditions'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
```

**Middleware de validation :**

```typescript
// middleware/validator.ts
import { Request, Response, NextFunction } from 'express';
import { AnyZodObject, ZodError } from 'zod';

export function validate(schema: AnyZodObject) {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            // Valider et parser les données
            const validated = await schema.parseAsync(req.body);
            
            // Remplacer req.body par les données validées et normalisées
            req.body = validated;
            
            next();
        } catch (error) {
            if (error instanceof ZodError) {
                // Formater les erreurs pour une réponse claire
                const errors = error.errors.map(err => ({
                    field: err.path.join('.'),
                    message: err.message
                }));
                
                return res.status(400).json({
                    error: 'Validation failed',
                    details: errors
                });
            }
            
            next(error);
        }
    };
}
```

### 5.2.3 Validation alternative avec express-validator

```typescript
import { body, validationResult } from 'express-validator';

export const registerValidation = [
    body('email')
        .isEmail().withMessage('Invalid email')
        .normalizeEmail()
        .toLowerCase(),
    
    body('password')
        .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
        .matches(/[a-z]/).withMessage('Must contain lowercase')
        .matches(/[A-Z]/).withMessage('Must contain uppercase')
        .matches(/\d/).withMessage('Must contain number')
        .matches(/[^a-zA-Z0-9]/).withMessage('Must contain special character'),
    
    body('name')
        .trim()
        .isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    
    // Middleware pour gérer les erreurs
    (req: Request, res: Response, next: NextFunction) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }
        next();
    }
];
```

---

## 5.3 Normalisation des données

### 5.3.1 Email normalization

```typescript
function normalizeEmail(email: string): string {
    // 1. Trim et lowercase
    let normalized = email.trim().toLowerCase();
    
    // 2. Gérer les alias Gmail (user+tag@gmail.com → user@gmail.com)
    if (normalized.endsWith('@gmail.com')) {
        const [local] = normalized.split('@');
        const cleanLocal = local.replace(/\+.*$/, '').replace(/\./g, '');
        normalized = `${cleanLocal}@gmail.com`;
    }
    
    return normalized;
}

// Tests
normalizeEmail('  User@Example.COM  ');        // → 'user@example.com'
normalizeEmail('john.doe+spam@gmail.com');     // → 'johndoe@gmail.com'
normalizeEmail('ADMIN@Company.com');           // → 'admin@company.com'
```

**⚠️ Attention :** La normalisation des alias Gmail peut empêcher un utilisateur de créer plusieurs comptes, mais peut aussi être une feature de sécurité.

### 5.3.2 Name normalization

```typescript
function normalizeName(name: string): string {
    return name
        .trim()
        .replace(/\s+/g, ' ')  // Remplacer plusieurs espaces par un seul
        .replace(/[^\p{L}\s'-]/gu, '')  // Garder uniquement lettres, espaces, tirets, apostrophes
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
}

// Tests
normalizeName('  john   DOE  ');          // → 'John Doe'
normalizeName('jean-pierre o\'brien');    // → 'Jean-Pierre O'Brien'
normalizeName('josé maría 123');          // → 'José María'
```

---

## 5.4 Implémentation complète

### 5.4.1 Controller d'inscription

```typescript
// controllers/auth.controller.ts
import { Request, Response } from 'express';
import { authService } from '../services/auth.service';
import { generateToken } from '../utils/jwt';

export const authController = {
    async register(req: Request, res: Response) {
        try {
            const { email, password, name } = req.body;
            
            // Créer l'utilisateur (service contient toute la logique)
            const user = await authService.register(email, password, name);
            
            // Générer le JWT
            const token = generateToken({
                userId: user.id,
                email: user.email,
                role: user.role
            });
            
            // Définir le cookie httpOnly
            res.cookie('token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 7 * 24 * 60 * 60 * 1000  // 7 jours
            });
            
            // Réponse (ne pas inclure le passwordHash !)
            res.status(201).json({
                message: 'Registration successful',
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role,
                    isEmailVerified: user.isEmailVerified
                }
            });
        } catch (error: any) {
            // Logger l'erreur (en production, utiliser un logger comme Winston)
            console.error('Registration error:', error);
            
            // Ne pas révéler trop d'informations
            if (error.message === 'Email already in use') {
                return res.status(409).json({
                    error: 'Email already registered'
                });
            }
            
            res.status(500).json({
                error: 'Registration failed. Please try again.'
            });
        }
    }
};
```

### 5.4.2 Service d'inscription

```typescript
// services/auth.service.ts
import { prisma } from '../config/database';
import { PasswordHasher } from '../utils/hash';
import { emailService } from './email.service';
import crypto from 'crypto';

export const authService = {
    async register(email: string, password: string, name: string) {
        // 1. Vérifier si l'email existe déjà
        const existingUser = await prisma.user.findUnique({
            where: { email }
        });
        
        if (existingUser) {
            throw new Error('Email already in use');
        }
        
        // 2. Vérifier la liste noire de mots de passe
        await this.checkPasswordAgainstBreaches(password);
        
        // 3. Hasher le mot de passe
        const passwordHash = await PasswordHasher.hash(password);
        
        // 4. Créer l'utilisateur et le token de vérification (transaction)
        const result = await prisma.$transaction(async (tx) => {
            // Créer l'utilisateur
            const user = await tx.user.create({
                data: {
                    email,
                    name,
                    passwordHash,
                    isEmailVerified: false,
                }
            });
            
            // Générer un token de vérification
            const verificationToken = crypto.randomBytes(32).toString('hex');
            
            await tx.emailVerificationToken.create({
                data: {
                    userId: user.id,
                    token: verificationToken,
                    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24h
                }
            });
            
            return { user, verificationToken };
        });
        
        // 5. Envoyer l'email de vérification (async, pas bloquant)
        emailService.sendVerificationEmail(
            result.user.email,
            result.user.name,
            result.verificationToken
        ).catch(error => {
            // Logger l'erreur mais ne pas bloquer l'inscription
            console.error('Failed to send verification email:', error);
        });
        
        return result.user;
    },
    
    /**
     * Vérifier si le mot de passe a été compromis (Have I Been Pwned API)
     */
    async checkPasswordAgainstBreaches(password: string): Promise<void> {
        // Implémenter avec l'API Have I Been Pwned
        // Voir section 5.5.3
    },
};
```

### 5.4.3 Route d'inscription

```typescript
// routes/auth.routes.ts
import express from 'express';
import { authController } from '../controllers/auth.controller';
import { validate } from '../middleware/validator';
import { registerSchema } from '../validators/auth.validator';
import { rateLimiter } from '../middleware/rateLimiter';

const router = express.Router();

router.post(
    '/register',
    rateLimiter({
        windowMs: 15 * 60 * 1000,  // 15 minutes
        max: 5,  // 5 tentatives max par IP
        message: 'Too many registration attempts. Please try again later.'
    }),
    validate(registerSchema),
    authController.register
);

export default router;
```

### 5.4.4 Configuration de l'app

```typescript
// app.ts
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import cors from 'cors';
import authRoutes from './routes/auth.routes';

const app = express();

// Sécurité
app.use(helmet());
app.use(cors({
    origin: process.env.FRONTEND_URL,
    credentials: true
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Routes
app.use('/api/auth', authRoutes);

// Gestionnaire d'erreurs global
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    
    res.status(err.status || 500).json({
        error: process.env.NODE_ENV === 'production' 
            ? 'Internal server error' 
            : err.message
    });
});

export default app;
```

---

## 5.5 Erreurs à éviter absolument

### 5.5.1 ❌ Révéler si un email existe

**Mauvais (vulnérable à l'énumération) :**

```typescript
// ❌ NE PAS FAIRE
if (existingUser) {
    return res.status(400).json({ error: 'This email is already registered' });
}
```

**Pourquoi c'est dangereux ?**

Un attaquant peut tester des millions d'emails pour savoir qui utilise votre service :

```javascript
const emails = ['ceo@company.com', 'admin@bank.com', ...];

for (const email of emails) {
    const response = await fetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password: 'test', name: 'test' })
    });
    
    if (response.json().error === 'This email is already registered') {
        console.log(`✓ ${email} uses this service`);
    }
}
```

**✅ Bon (résistant à l'énumération) :**

```typescript
// Option 1 : Message générique
if (existingUser) {
    // Simuler un délai pour éviter le timing attack
    await new Promise(resolve => setTimeout(resolve, 200));
    
    return res.status(200).json({
        message: 'If this email is not already registered, a verification link has been sent.'
    });
}

// Option 2 : Envoyer un email même si déjà inscrit
if (existingUser) {
    await emailService.sendAlreadyRegisteredEmail(email);
    
    return res.status(200).json({
        message: 'A verification link has been sent to your email.'
    });
}
```

### 5.5.2 ❌ Retourner le passwordHash

**Mauvais :**

```typescript
// ❌ DANGER : expose le hash du mot de passe
const user = await prisma.user.create({
    data: { email, name, passwordHash }
});

res.json({ user });  // Contient user.passwordHash !
```

**✅ Bon : Utiliser `select` pour exclure les champs sensibles**

```typescript
const user = await prisma.user.create({
    data: { email, name, passwordHash },
    select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        // passwordHash n'est pas inclus
    }
});

res.json({ user });  // Sécurisé
```

### 5.5.3 ❌ Ne pas vérifier les mots de passe compromis

**Intégration Have I Been Pwned :**

```typescript
import crypto from 'crypto';
import axios from 'axios';

async function isPasswordPwned(password: string): Promise<boolean> {
    // 1. Hasher le mot de passe en SHA-1
    const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    
    // 2. Extraire le préfixe (5 premiers caractères)
    const prefix = sha1.substring(0, 5);
    const suffix = sha1.substring(5);
    
    // 3. Requête à l'API (k-anonymity : le mot de passe complet n'est jamais envoyé)
    const response = await axios.get(`https://api.pwnedpasswords.com/range/${prefix}`);
    
    // 4. Vérifier si le suffixe est dans la réponse
    const hashes = response.data.split('\n');
    for (const line of hashes) {
        const [hashSuffix, count] = line.split(':');
        if (hashSuffix === suffix) {
            console.log(`⚠️ Password found in ${count} breaches`);
            return true;
        }
    }
    
    return false;
}

// Utilisation dans le service
if (await isPasswordPwned(password)) {
    throw new Error('This password has been compromised in a data breach. Please choose a different password.');
}
```

### 5.5.4 ❌ Pas de rate limiting

**Sans rate limiting :**

```typescript
// ❌ Un attaquant peut créer des millions de comptes
router.post('/register', authController.register);
```

**✅ Avec rate limiting :**

```typescript
import rateLimit from 'express-rate-limit';

const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,  // 15 minutes
    max: 5,  // 5 inscriptions max par IP
    message: 'Too many accounts created. Please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

router.post('/register', registerLimiter, authController.register);
```

### 5.5.5 ❌ Accepter des emails jetables

```typescript
// Liste des domaines email jetables
const disposableEmailDomains = [
    'tempmail.com',
    '10minutemail.com',
    'guerrillamail.com',
    // ... ou utiliser un service comme https://github.com/disposable/disposable-email-domains
];

function isDisposableEmail(email: string): boolean {
    const domain = email.split('@')[1];
    return disposableEmailDomains.includes(domain);
}

// Dans le service
if (isDisposableEmail(email)) {
    throw new Error('Disposable email addresses are not allowed');
}
```

---

## 5.6 Service d'email

### 5.6.1 Configuration avec Nodemailer

```typescript
// services/email.service.ts
import nodemailer from 'nodemailer';

class EmailService {
    private transporter;
    
    constructor() {
        this.transporter = nodemailer.createTransporter({
            host: process.env.SMTP_HOST,
            port: parseInt(process.env.SMTP_PORT || '587'),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });
    }
    
    async sendVerificationEmail(
        to: string,
        name: string,
        token: string
    ): Promise<void> {
        const verificationUrl = `${process.env.FRONTEND_URL}/verify-email?token=${token}`;
        
        await this.transporter.sendMail({
            from: `"${process.env.APP_NAME}" <${process.env.SMTP_FROM}>`,
            to,
            subject: 'Verify your email address',
            html: `
                <h1>Welcome ${name}!</h1>
                <p>Please verify your email address by clicking the link below:</p>
                <a href="${verificationUrl}">Verify Email</a>
                <p>This link will expire in 24 hours.</p>
                <p>If you didn't create an account, please ignore this email.</p>
            `
        });
    }
    
    async sendWelcomeEmail(to: string, name: string): Promise<void> {
        await this.transporter.sendMail({
            from: `"${process.env.APP_NAME}" <${process.env.SMTP_FROM}>`,
            to,
            subject: 'Welcome!',
            html: `
                <h1>Welcome to ${process.env.APP_NAME}, ${name}!</h1>
                <p>Your account has been successfully verified.</p>
            `
        });
    }
}

export const emailService = new EmailService();
```

### 5.6.2 Template HTML professionnel

```typescript
function getEmailTemplate(title: string, content: string, ctaText?: string, ctaUrl?: string): string {
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #4F46E5; color: white; padding: 20px; text-align: center; }
                .content { background: #f9f9f9; padding: 30px; }
                .cta-button { 
                    display: inline-block; 
                    padding: 12px 30px; 
                    background: #4F46E5; 
                    color: white; 
                    text-decoration: none; 
                    border-radius: 5px;
                    margin: 20px 0;
                }
                .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>${process.env.APP_NAME}</h1>
                </div>
                <div class="content">
                    <h2>${title}</h2>
                    ${content}
                    ${ctaText && ctaUrl ? `<a href="${ctaUrl}" class="cta-button">${ctaText}</a>` : ''}
                </div>
                <div class="footer">
                    <p>© ${new Date().getFullYear()} ${process.env.APP_NAME}. All rights reserved.</p>
                    <p>If you didn't request this email, please ignore it.</p>
                </div>
            </div>
        </body>
        </html>
    `;
}
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Toujours valider** côté backend (ne jamais faire confiance au client)
2. **Normaliser** les données (email lowercase, trim...)
3. **Ne pas révéler** si un email existe (énumération)
4. **Ne jamais retourner** le passwordHash
5. **Rate limiting** obligatoire sur l'inscription
6. **Vérifier** les mots de passe compromis (Have I Been Pwned)
7. **Utiliser des transactions** pour garantir la cohérence
8. **Envoyer un email** de vérification (sécurité + UX)

---

## 🚀 Exercice pratique

**Mission :** Implémenter une fonction de validation de force de mot de passe avec score

```typescript
interface PasswordStrengthResult {
    score: number;  // 0-100
    feedback: string[];
    isValid: boolean;
}

function checkPasswordStrength(password: string): PasswordStrengthResult {
    // À implémenter !
}
```

---

**Prochaine étape :** [Chapitre 6 - API de connexion (Login)](./chapitre-6-api-connexion.md)

