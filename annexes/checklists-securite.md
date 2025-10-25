# Checklists de sécurité

## ✅ Checklist Backend

### Stockage des mots de passe
- [ ] Utiliser Argon2 ou bcrypt (jamais MD5/SHA256 seul)
- [ ] Cost factor élevé (bcrypt: 12+, Argon2: recommandations OWASP)
- [ ] Pepper optionnel mais recommandé
- [ ] Ne JAMAIS stocker les mots de passe en clair
- [ ] Vérifier contre Have I Been Pwned API

### Authentification
- [ ] HTTPS obligatoire (redirect HTTP → HTTPS)
- [ ] Cookies httpOnly pour les tokens
- [ ] secure: true en production
- [ ] sameSite: 'strict' pour protection CSRF
- [ ] Access tokens courts (15 min)
- [ ] Refresh tokens longs mais révocables
- [ ] Rate limiting sur /login (5-10 tentatives/15 min)
- [ ] Progressive delay après échecs
- [ ] Verrouillage de compte après N échecs
- [ ] Messages d'erreur génériques (ne pas révéler si email existe)

### Tokens
- [ ] JWT avec expiration (exp claim)
- [ ] Signature avec secret fort (min 256 bits)
- [ ] Vérifier l'expiration côté serveur
- [ ] Révoquer les refresh tokens en base
- [ ] Rotation des refresh tokens (optionnel)
- [ ] Nettoyer les tokens expirés régulièrement

### API
- [ ] Validation stricte des entrées (Zod, Joi, etc.)
- [ ] Échapper les sorties (prévention XSS)
- [ ] Rate limiting par endpoint
- [ ] CORS configuré correctement
- [ ] Headers de sécurité (Helmet.js)
- [ ] Audit logging des actions sensibles

### Base de données
- [ ] Connexions chiffrées (SSL/TLS)
- [ ] Credentials en variables d'environnement
- [ ] Principe du moindre privilège (user DB avec permissions limitées)
- [ ] Backups réguliers et chiffrés
- [ ] Index sur colonnes de recherche

### 2FA
- [ ] TOTP recommandé (Google Authenticator)
- [ ] Backup codes générés et hashés
- [ ] SMS OTP en dernier recours
- [ ] Vérifier code + time window

---

## ✅ Checklist Frontend

### Stockage des tokens
- [ ] ❌ JAMAIS localStorage
- [ ] ✅ Cookies httpOnly pour refresh tokens
- [ ] ✅ Mémoire (state) pour access tokens
- [ ] Refresh automatique transparent

### Formulaires
- [ ] Validation côté client (UX)
- [ ] Validation côté serveur (sécurité)
- [ ] Champs password avec type="password"
- [ ] Toggle show/hide password
- [ ] Labels visibles (pas seulement placeholders)
- [ ] Feedback immédiat sur erreurs
- [ ] Loading states pendant soumission

### Routes protégées
- [ ] Vérifier authentification avant render
- [ ] Afficher loader pendant vérification
- [ ] Redirect vers /login si non authentifié
- [ ] Vérifier les rôles si nécessaire

### Sécurité
- [ ] Échapper toutes les entrées utilisateur
- [ ] Ne JAMAIS utiliser dangerouslySetInnerHTML sans sanitization
- [ ] CSP configuré
- [ ] HTTPS uniquement
- [ ] Pas de données sensibles en localStorage

---

## ✅ Checklist Déploiement

### Configuration
- [ ] Variables d'environnement sécurisées
- [ ] Secrets rotatés régulièrement
- [ ] Logs configurés (Winston, Sentry)
- [ ] Monitoring activé (Prometheus, DataDog)
- [ ] Alertes configurées (brute-force, errors)

### Scalabilité
- [ ] Load balancing si > 1 serveur
- [ ] Connection pooling DB
- [ ] Caching (Redis) si nécessaire
- [ ] CDN pour assets statiques

### Sécurité infrastructure
- [ ] Firewall configuré
- [ ] SSH avec clés (pas password)
- [ ] Mises à jour automatiques de sécurité
- [ ] Backups automatisés et testés
- [ ] WAF (Web Application Firewall) si possible

---

## ✅ Checklist RGPD

### Collecte de données
- [ ] Collecter uniquement les données nécessaires
- [ ] Informer clairement sur l'utilisation
- [ ] Consentement explicite (pas de pre-checked boxes)
- [ ] Politique de confidentialité accessible

### Droits des utilisateurs
- [ ] Droit d'accès (consulter ses données)
- [ ] Droit de rectification (corriger ses données)
- [ ] Droit à l'oubli (supprimer son compte)
- [ ] Droit à la portabilité (exporter ses données)
- [ ] Notification en cas de breach (< 72h)

---

## ✅ Checklist Tests

### Tests d'authentification
- [ ] Login avec credentials valides
- [ ] Login avec credentials invalides
- [ ] Login avec email inexistant
- [ ] Brute-force bloqué après N tentatives
- [ ] Token expiré retourne 401
- [ ] Token invalide retourne 401

### Tests d'autorisation
- [ ] User ne peut pas accéder aux ressources admin
- [ ] User peut modifier ses propres ressources
- [ ] User ne peut pas modifier les ressources d'autrui
- [ ] Admin peut accéder aux ressources admin

### Tests de sécurité
- [ ] XSS : injecter <script> dans les inputs
- [ ] CSRF : requête cross-origin sans token
- [ ] SQL injection : tester ' OR '1'='1
- [ ] Rate limiting : dépasser la limite
- [ ] Token reuse : utiliser un token révoqué

---

## 🎯 Score de sécurité

**Calculez votre score :**
- ✅ Toutes les cases cochées : 🏆 Excellent (90-100%)
- ✅ 80%+ : 🟢 Bon
- ✅ 60-80% : 🟡 À améliorer
- ❌ < 60% : 🔴 Critique

---

[Retour au sommaire](../README.md)

