# Exercices pratiques et quiz

## 🎯 Exercice 1 : Audit de sécurité

**Analysez ce code et identifiez toutes les vulnérabilités :**

```javascript
const express = require('express');
const app = express();

let users = [
    { id: 1, email: "admin@site.com", password: "admin123", role: "admin" }
];

app.post('/register', (req, res) => {
    const { email, password } = req.body;
    users.push({ 
        id: users.length + 1, 
        email, 
        password,
        role: req.body.role || 'user'
    });
    res.json({ message: "User created", user: users[users.length - 1] });
});

app.post('/login', (req, res) => {
    const { email, password } = req.body;
    const user = users.find(u => u.email === email && u.password === password);
    
    if (user) {
        res.json({ message: "Login successful", user });
    } else {
        res.status(401).json({ error: "Email or password incorrect" });
    }
});

app.get('/admin/users', (req, res) => {
    res.json({ users });
});

app.listen(3000);
```

<details>
<summary>Voir les réponses (16 vulnérabilités)</summary>

1. ❌ Mots de passe stockés en clair
2. ❌ Pas de validation des entrées
3. ❌ Pas de rate limiting
4. ❌ Stockage en mémoire (perdu au restart)
5. ❌ Pas d'HTTPS
6. ❌ Pas de helmet/CORS
7. ❌ Données sensibles retournées (password)
8. ❌ ID auto-incrémenté prévisible
9. ❌ Pas de token/session après login
10. ❌ Route /admin non protégée
11. ❌ Permet de définir son propre rôle à l'inscription
12. ❌ Timing attack (vérifie email puis password)
13. ❌ Pas d'échappement des entrées (XSS)
14. ❌ Pas de logs
15. ❌ Pas de validation de force du mot de passe
16. ❌ Révèle si l'email existe dans message d'erreur
</details>

---

## 🎯 Exercice 2 : Implémenter un système complet

**Mission :** Créer un système d'authentification sécurisé avec :
- Inscription avec email/password
- Login avec JWT
- Route protégée
- 2FA avec TOTP
- Reset password

**Stack suggérée :** Node.js + Express + Prisma + React

**Critères de réussite :**
- [ ] Mots de passe hashés avec Argon2
- [ ] Cookies httpOnly
- [ ] Rate limiting
- [ ] Validation des entrées
- [ ] Tests automatisés

---

## 🎯 Exercice 3 : Password Strength Meter

**Créez une fonction qui évalue la force d'un mot de passe :**

```typescript
interface PasswordStrength {
    score: number;  // 0-100
    feedback: string[];
    isValid: boolean;
}

function evaluatePassword(password: string): PasswordStrength {
    // À implémenter !
}
```

**Tests :**
```typescript
expect(evaluatePassword('password')).toHaveProperty('score', 10);
expect(evaluatePassword('P@ssw0rd123!')).toHaveProperty('score', 80);
expect(evaluatePassword('correct horse battery staple')).toHaveProperty('score', 90);
```

<details>
<summary>Solution</summary>

```typescript
function evaluatePassword(password: string): PasswordStrength {
    let score = 0;
    const feedback: string[] = [];
    
    // Longueur
    if (password.length < 8) {
        feedback.push('Too short (min 8 characters)');
        return { score: 0, feedback, isValid: false };
    }
    score += Math.min(password.length * 2, 30);
    
    // Diversité
    if (/[a-z]/.test(password)) score += 10;
    if (/[A-Z]/.test(password)) score += 10;
    if (/\d/.test(password)) score += 10;
    if (/[^a-zA-Z\d]/.test(password)) score += 10;
    
    // Patterns courants
    const common = ['password', 'qwerty', '123456', 'admin'];
    if (common.some(c => password.toLowerCase().includes(c))) {
        score -= 30;
        feedback.push('Contains common patterns');
    }
    
    // Longueur bonus
    if (password.length > 16) score += 20;
    
    // Feedback
    if (score >= 80) feedback.push('Strong password');
    else if (score >= 60) feedback.push('Good password');
    else feedback.push('Weak password');
    
    return {
        score: Math.max(0, Math.min(100, score)),
        feedback,
        isValid: score >= 60
    };
}
```
</details>

---

## 📝 Quiz Final

### Question 1 : Vrai ou Faux ?
"Base64 est un algorithme de chiffrement sécurisé pour les mots de passe."

<details>
<summary>Réponse</summary>

**FAUX** - Base64 est un encodage, PAS un chiffrement. Il est réversible instantanément.
</details>

### Question 2 : Quelle est la différence entre authentication et authorization ?

<details>
<summary>Réponse</summary>

- **Authentication** : "Qui es-tu ?" (vérifier l'identité)
- **Authorization** : "Que peux-tu faire ?" (vérifier les permissions)
</details>

### Question 3 : Pourquoi ne pas stocker les JWT dans localStorage ?

<details>
<summary>Réponse</summary>

localStorage est accessible par JavaScript, donc vulnérable aux attaques XSS. Un script malveillant peut voler le token.
</details>

### Question 4 : Quelle est la durée de vie recommandée pour un access token ?

<details>
<summary>Réponse</summary>

**15 minutes** - Court pour limiter la fenêtre d'exploitation si volé.
</details>

### Question 5 : Quel algorithme de hashing choisir en 2024 ?

<details>
<summary>Réponse</summary>

**Argon2id** (préféré) ou **bcrypt** (solid). JAMAIS MD5/SHA256 seul.
</details>

### Question 6 : Comment protéger contre CSRF ?

<details>
<summary>Réponse</summary>

- **SameSite='strict'** sur les cookies (le plus simple)
- **CSRF tokens** pour les cas complexes
- Vérifier l'origin/referer header
</details>

### Question 7 : Qu'est-ce qu'un salt et pourquoi est-il nécessaire ?

<details>
<summary>Réponse</summary>

Un salt est une valeur aléatoire unique ajoutée au mot de passe avant hashing. Il empêche :
- Les rainbow tables (tables précalculées)
- Deux utilisateurs avec le même mot de passe d'avoir le même hash
</details>

### Question 8 : Combien de temps devrait prendre un hash de mot de passe ?

<details>
<summary>Réponse</summary>

**300-500ms** selon OWASP. Assez lent pour ralentir les attaques, assez rapide pour ne pas dégrader l'UX.
</details>

---

## 🏆 Projet Final

**Créez une application complète avec :**

### Backend
- [ ] API REST avec Express + Prisma
- [ ] Inscription/Login/Logout
- [ ] JWT avec refresh tokens
- [ ] 2FA avec TOTP
- [ ] Reset password par email
- [ ] Rate limiting
- [ ] Logs et monitoring
- [ ] Tests avec Jest

### Frontend
- [ ] Interface React/Next.js
- [ ] Formulaires avec validation
- [ ] Gestion d'état (Zustand/Context)
- [ ] Routes protégées
- [ ] Feedback utilisateur
- [ ] Responsive design

### Déploiement
- [ ] Docker
- [ ] Déployer sur Railway/Render
- [ ] CI/CD avec GitHub Actions
- [ ] Variables d'environnement sécurisées

---

[Retour au sommaire](../README.md)

