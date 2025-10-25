# Chapitre 18 : Dark patterns et bonnes pratiques d'éthique UX

## 📋 Dans ce chapitre

- Qu'est-ce qu'un dark pattern ?
- Exemples de mauvaises pratiques
- Principes d'éthique UX
- RGPD et consentement
- Design transparent et honnête

---

## 18.1 Dark Patterns à éviter

### ❌ Dark Pattern #1 : Pre-checked boxes

```html
<!-- ❌ MAUVAIS : Case cochée par défaut -->
<label>
    <input type="checkbox" checked />
    I agree to receive marketing emails (uncheck to opt-out)
</label>

<!-- ✅ BON : Case non cochée par défaut -->
<label>
    <input type="checkbox" />
    I want to receive marketing emails (optional)
</label>
```

### ❌ Dark Pattern #2 : Difficulté de désabonnement

```tsx
// ❌ MAUVAIS : Désabonnement caché
<button className="text-xs text-gray-400 hidden">Unsubscribe</button>

// ✅ BON : Désabonnement clair
<button className="text-sm text-blue-600 underline">
    Manage email preferences
</button>
```

### ❌ Dark Pattern #3 : Forced continuity

```tsx
// ❌ MAUVAIS : Impossible d'annuler sans passer par le support
"To cancel your subscription, please contact support@..."

// ✅ BON : Annulation en un clic
<button onClick={cancelSubscription}>
    Cancel subscription (takes effect immediately)
</button>
```

### ❌ Dark Pattern #4 : Confirmshaming

```tsx
// ❌ MAUVAIS : Culpabiliser l'utilisateur
<button>Yes, I want to save money</button>
<button className="text-gray-500">No, I hate savings</button>

// ✅ BON : Neutre et respectueux
<button>Subscribe to newsletter</button>
<button>Not now</button>
```

### ❌ Dark Pattern #5 : Privacy Zuckering

```tsx
// ❌ MAUVAIS : Partage automatique sans consentement
<button onClick={postToFacebook}>Continue</button>
<p className="text-xs">By continuing, you allow us to post on your behalf</p>

// ✅ BON : Consentement explicite
<label>
    <input type="checkbox" />
    Allow posting to my social media
</label>
<button disabled={!consent}>Continue</button>
```

---

## 18.2 Principes d'éthique UX

### ✅ Principe 1 : Transparence

```tsx
// ✅ Informer clairement sur l'utilisation des données
function RegisterForm() {
    return (
        <form>
            <input type="email" />
            <input type="password" />
            
            <div className="bg-blue-50 p-4 rounded mb-4">
                <h3 className="font-semibold">Your data privacy</h3>
                <ul className="text-sm mt-2 space-y-1">
                    <li>✓ We never sell your data</li>
                    <li>✓ Your email is used only for account notifications</li>
                    <li>✓ You can delete your account anytime</li>
                </ul>
            </div>
            
            <button type="submit">Create account</button>
        </form>
    );
}
```

### ✅ Principe 2 : Consentement éclairé

```tsx
// ✅ Expliquer AVANT de demander le consentement
function CookieBanner() {
    return (
        <div className="fixed bottom-0 inset-x-0 bg-white border-t p-4">
            <h3 className="font-semibold">We value your privacy</h3>
            <p className="text-sm mt-2">
                We use essential cookies for the app to function, and optional analytics cookies to improve your experience.
            </p>
            
            <div className="mt-4 space-y-2">
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked disabled />
                    Essential cookies (required)
                </label>
                <label className="flex items-center gap-2">
                    <input type="checkbox" />
                    Analytics cookies (optional)
                </label>
            </div>
            
            <div className="mt-4 flex gap-2">
                <button>Accept selection</button>
                <button>Accept all</button>
                <a href="/privacy" className="underline">Learn more</a>
            </div>
        </div>
    );
}
```

### ✅ Principe 3 : Respect de la vie privée

```tsx
// ✅ Privacy by design
const privacySettings = {
    defaults: {
        shareProfile: false,          // Privé par défaut
        showEmail: false,             // Caché par défaut
        allowDataCollection: false,   // Opt-in, pas opt-out
        newsletterSubscription: false // Non coché par défaut
    }
};

// ✅ Données minimales
function RegisterForm() {
    return (
        <form>
            <input type="email" required />
            <input type="password" required />
            {/* Pas de : date de naissance, téléphone, adresse, etc. */}
            {/* Sauf si strictement nécessaire */}
        </form>
    );
}
```

### ✅ Principe 4 : Droit à l'oubli (RGPD)

```tsx
// ✅ Permettre la suppression facile du compte
function DeleteAccount() {
    const [confirmText, setConfirmText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    
    const handleDelete = async () => {
        if (confirmText !== 'DELETE') return;
        
        setIsDeleting(true);
        
        await fetch('/api/user/delete', {
            method: 'DELETE',
            credentials: 'include'
        });
        
        // Déconnexion et redirect
    };
    
    return (
        <div className="bg-red-50 border border-red-200 p-6 rounded">
            <h2 className="text-xl font-semibold text-red-900">Delete your account</h2>
            
            <div className="mt-4 text-sm text-red-800">
                <p className="font-semibold">This will permanently:</p>
                <ul className="list-disc list-inside mt-2">
                    <li>Delete all your personal data</li>
                    <li>Remove all your posts and comments</li>
                    <li>Cancel any active subscriptions</li>
                </ul>
            </div>
            
            <div className="mt-4">
                <label className="block text-sm font-medium mb-2">
                    Type "DELETE" to confirm
                </label>
                <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    className="border rounded px-3 py-2"
                />
            </div>
            
            <div className="mt-4 flex gap-2">
                <button
                    onClick={handleDelete}
                    disabled={confirmText !== 'DELETE' || isDeleting}
                    className="bg-red-600 text-white px-4 py-2 rounded disabled:opacity-50"
                >
                    {isDeleting ? 'Deleting...' : 'Delete my account permanently'}
                </button>
                <a href="/dashboard" className="px-4 py-2">
                    Cancel
                </a>
            </div>
        </div>
    );
}
```

---

## 18.3 RGPD et conformité

### ✅ Checklist RGPD pour l'authentification

```typescript
// 1. ✅ Collecter uniquement les données nécessaires
interface UserRegistration {
    email: string;      // ✅ Nécessaire
    password: string;   // ✅ Nécessaire
    name: string;       // ✅ Utile
    // birthDate: Date; // ❌ Pas nécessaire sauf si requis légalement
    // phoneNumber: string; // ❌ Sauf si 2FA par SMS
}

// 2. ✅ Informer clairement sur l'utilisation des données
const privacyNotice = `
We collect and process your personal data to:
- Create and manage your account
- Provide our services
- Send important account notifications
- Comply with legal obligations

You have the right to:
- Access your data
- Correct inaccurate data
- Request deletion of your data
- Export your data
- Object to processing

Contact: privacy@myapp.com
`;

// 3. ✅ Permettre l'export des données
async function exportUserData(req: Request, res: Response) {
    const userId = req.user!.userId;
    
    const data = {
        user: await prisma.user.findUnique({
            where: { id: userId },
            select: {
                email: true,
                name: true,
                createdAt: true,
                // Exclure : passwordHash, twoFactorSecret, etc.
            }
        }),
        posts: await prisma.post.findMany({
            where: { authorId: userId }
        }),
        // ... autres données
    };
    
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename=my-data.json');
    res.json(data);
}

// 4. ✅ Permettre la suppression complète
async function deleteUserAccount(req: Request, res: Response) {
    const userId = req.user!.userId;
    
    await prisma.$transaction([
        // Supprimer toutes les données associées
        prisma.post.deleteMany({ where: { authorId: userId } }),
        prisma.loginLog.deleteMany({ where: { userId } }),
        prisma.refreshToken.deleteMany({ where: { userId } }),
        prisma.user.delete({ where: { id: userId } })
    ]);
    
    res.json({ message: 'Account deleted successfully' });
}
```

---

## 18.4 Messages d'erreur éthiques

### ❌ Messages vagues ou trompeurs

```tsx
// ❌ MAUVAIS
"An error occurred"
"Something went wrong"
"Error 500"
```

### ✅ Messages clairs et actionnables

```tsx
// ✅ BON
"Your password is incorrect. Try again or reset your password."

"This email is already registered. Try logging in instead."

"We couldn't connect to the server. Please check your internet connection and try again."
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **❌ Éviter les dark patterns** : pre-checked boxes, confirmshaming, forced continuity
2. **✅ Transparence** : Expliquer clairement l'utilisation des données
3. **✅ Consentement éclairé** : Opt-in par défaut, pas opt-out
4. **✅ Privacy by design** : Collecter le minimum de données
5. **✅ RGPD** : Droit à l'accès, rectification, suppression, export
6. **✅ Messages clairs** : Actionnables et respectueux
7. **✅ Faciliter la désactivation/suppression** : Ne pas forcer la continuité

---

## 🎯 Quiz final

**Question :** Pourquoi est-il important de ne pas pre-check les cases de consentement ?

<details>
<summary>Voir la réponse</summary>

Le RGPD exige un consentement **actif** et **éclairé**. Une case pré-cochée ne démontre pas que l'utilisateur a fait un choix conscient. C'est aussi une question d'éthique : respecter le choix de l'utilisateur plutôt que de profiter de son inattention.
</details>

---

**Prochaine étape :** [Partie V - Déploiement et scalabilité](../partie-5-deploiement-scalabilite/chapitre-19-deploiement-serveur.md)

