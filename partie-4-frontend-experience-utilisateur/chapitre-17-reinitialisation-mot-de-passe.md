# Chapitre 17 : Réinitialisation et changement de mot de passe

## 📋 Dans ce chapitre

- Flow de réinitialisation de mot de passe
- Email verification
- Magic links
- Changement de mot de passe

---

## 17.1 Réinitialisation de mot de passe

### 17.1.1 Flow complet

```
1. User clique "Forgot password"
2. Enter email → Backend envoie un email avec un token
3. User clique sur le lien (avec token) dans l'email
4. Formulaire de nouveau mot de passe
5. Backend vérifie le token et change le mot de passe
6. User peut se connecter avec le nouveau mot de passe
```

### 17.1.2 Backend

```typescript
// controllers/password.controller.ts
import crypto from 'crypto';

export const passwordController = {
    async requestReset(req: Request, res: Response) {
        const { email } = req.body;
        
        const user = await prisma.user.findUnique({ where: { email } });
        
        // ✅ Ne jamais révéler si l'email existe
        if (!user) {
            return res.json({
                message: 'If that email exists, a reset link has been sent'
            });
        }
        
        // Générer un token sécurisé
        const resetToken = crypto.randomBytes(32).toString('hex');
        const hashedToken = await bcrypt.hash(resetToken, 12);
        
        // Stocker en base
        await prisma.passwordResetToken.create({
            data: {
                userId: user.id,
                token: hashedToken,
                expiresAt: new Date(Date.now() + 60 * 60 * 1000)  // 1 heure
            }
        });
        
        // Envoyer l'email
        const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
        await emailService.sendPasswordReset(user.email, resetUrl);
        
        res.json({
            message: 'If that email exists, a reset link has been sent'
        });
    },
    
    async resetPassword(req: Request, res: Response) {
        const { token, newPassword } = req.body;
        
        // Trouver le token non expiré
        const tokenRecords = await prisma.passwordResetToken.findMany({
            where: {
                expiresAt: { gt: new Date() },
                usedAt: null
            },
            include: { user: true }
        });
        
        // Vérifier le token
        let validToken = null;
        for (const record of tokenRecords) {
            const isValid = await bcrypt.compare(token, record.token);
            if (isValid) {
                validToken = record;
                break;
            }
        }
        
        if (!validToken) {
            return res.status(400).json({
                error: 'Invalid or expired reset token'
            });
        }
        
        // Changer le mot de passe
        const passwordHash = await PasswordHasher.hash(newPassword);
        await prisma.user.update({
            where: { id: validToken.userId },
            data: {
                passwordHash,
                passwordChangedAt: new Date()
            }
        });
        
        // Marquer le token comme utilisé
        await prisma.passwordResetToken.update({
            where: { id: validToken.id },
            data: { usedAt: new Date() }
        });
        
        // Révoquer toutes les sessions existantes
        await prisma.refreshToken.updateMany({
            where: { userId: validToken.userId },
            data: { revokedAt: new Date() }
        });
        
        res.json({ message: 'Password reset successful' });
    }
};
```

### 17.1.3 Frontend

```tsx
// pages/ForgotPassword.tsx
function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    
    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        
        try {
            await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });
            
            setIsSubmitted(true);
        } catch (error) {
            console.error(error);
        } finally {
            setIsLoading(false);
        }
    };
    
    if (isSubmitted) {
        return (
            <div className="text-center">
                <h1>Check your email</h1>
                <p>If an account exists for {email}, we've sent a password reset link.</p>
            </div>
        );
    }
    
    return (
        <form onSubmit={handleSubmit} className="max-w-md mx-auto">
            <h1>Forgot password</h1>
            <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                required
            />
            <button type="submit" disabled={isLoading}>
                {isLoading ? 'Sending...' : 'Send reset link'}
            </button>
        </form>
    );
}

// pages/ResetPassword.tsx
function ResetPasswordPage() {
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [isSuccess, setIsSuccess] = useState(false);
    
    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        
        if (newPassword !== confirmPassword) {
            setError('Passwords do not match');
            return;
        }
        
        try {
            const response = await fetch('/api/auth/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, newPassword })
            });
            
            if (!response.ok) {
                throw new Error('Reset failed');
            }
            
            setIsSuccess(true);
            setTimeout(() => {
                window.location.href = '/login';
            }, 2000);
        } catch (error) {
            setError('Failed to reset password. The link may have expired.');
        }
    };
    
    if (isSuccess) {
        return (
            <div className="text-center">
                <h1>Password reset successful!</h1>
                <p>Redirecting to login...</p>
            </div>
        );
    }
    
    return (
        <form onSubmit={handleSubmit}>
            <h1>Set new password</h1>
            <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                minLength={8}
                required
            />
            <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm password"
                required
            />
            {error && <p className="text-red-600">{error}</p>}
            <button type="submit">Reset password</button>
        </form>
    );
}
```

---

## 17.2 Magic Links (Passwordless)

### 17.2.1 Backend

```typescript
export const authController = {
    async sendMagicLink(req: Request, res: Response) {
        const { email } = req.body;
        
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
            return res.json({ message: 'If that email exists, a magic link has been sent' });
        }
        
        // Générer un token
        const token = crypto.randomBytes(32).toString('hex');
        const hashedToken = await bcrypt.hash(token, 12);
        
        await prisma.magicLink.create({
            data: {
                userId: user.id,
                token: hashedToken,
                expiresAt: new Date(Date.now() + 15 * 60 * 1000)  // 15 minutes
            }
        });
        
        const magicUrl = `${process.env.FRONTEND_URL}/auth/magic?token=${token}`;
        await emailService.sendMagicLink(user.email, magicUrl);
        
        res.json({ message: 'Magic link sent' });
    },
    
    async verifyMagicLink(req: Request, res: Response) {
        const { token } = req.body;
        
        const magicLinks = await prisma.magicLink.findMany({
            where: {
                expiresAt: { gt: new Date() },
                usedAt: null
            },
            include: { user: true }
        });
        
        let validLink = null;
        for (const link of magicLinks) {
            if (await bcrypt.compare(token, link.token)) {
                validLink = link;
                break;
            }
        }
        
        if (!validLink) {
            return res.status(400).json({ error: 'Invalid or expired link' });
        }
        
        // Marquer comme utilisé
        await prisma.magicLink.update({
            where: { id: validLink.id },
            data: { usedAt: new Date() }
        });
        
        // Connecter l'utilisateur
        const accessToken = generateToken(validLink.user);
        const refreshToken = await generateRefreshToken(validLink.user.id);
        
        res.cookie('refreshToken', refreshToken, { ... });
        res.json({ accessToken, user: validLink.user });
    }
};
```

---

## 17.3 Changement de mot de passe (authentifié)

```typescript
// Utilisateur déjà connecté qui veut changer son mot de passe
export const userController = {
    async changePassword(req: Request, res: Response) {
        const userId = req.user!.userId;
        const { currentPassword, newPassword } = req.body;
        
        const user = await prisma.user.findUnique({ where: { id: userId } });
        
        // Vérifier le mot de passe actuel
        const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!isValid) {
            return res.status(401).json({ error: 'Current password is incorrect' });
        }
        
        // Changer le mot de passe
        const passwordHash = await PasswordHasher.hash(newPassword);
        await prisma.user.update({
            where: { id: userId },
            data: {
                passwordHash,
                passwordChangedAt: new Date()
            }
        });
        
        // Optionnel : Révoquer les autres sessions
        await prisma.refreshToken.updateMany({
            where: {
                userId,
                id: { not: req.currentTokenId }  // Garder la session actuelle
            },
            data: { revokedAt: new Date() }
        });
        
        res.json({ message: 'Password changed successfully' });
    }
};
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Tokens sécurisés** : crypto.randomBytes + hash
2. **Expiration courte** : 1h pour reset, 15min pour magic links
3. **Usage unique** : Marquer comme utilisé après utilisation
4. **Révoquer sessions** : Après changement de mot de passe
5. **Ne jamais révéler** si l'email existe
6. **Magic links** : Alternative passwordless

---

**Prochaine étape :** [Chapitre 18 - Dark patterns et bonnes pratiques d'éthique UX](./chapitre-18-ethique-ux.md)

