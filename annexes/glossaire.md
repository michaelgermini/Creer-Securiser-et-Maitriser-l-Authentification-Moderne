# Glossaire technique

## A

**Access Token** : Token court (15 min) utilisé pour authentifier les requêtes API. Généralement un JWT.

**ABAC (Attribute-Based Access Control)** : Modèle de contrôle d'accès basé sur les attributs (rôle, département, heure, etc.).

**Argon2** : Algorithme de hashing moderne, gagnant de la Password Hashing Competition 2015.

**Authentication** : Processus de vérification de l'identité ("Qui es-tu ?").

**Authorization** : Processus de vérification des permissions ("Que peux-tu faire ?").

## B

**bcrypt** : Algorithme de hashing adaptatif, conçu pour être lent intentionnellement.

**Brute-force** : Attaque consistant à tester toutes les combinaisons possibles.

**Backup codes** : Codes de secours à usage unique pour le 2FA en cas de perte de l'appareil.

## C

**Cookie httpOnly** : Cookie inaccessible via JavaScript, protégeant contre XSS.

**CORS (Cross-Origin Resource Sharing)** : Mécanisme permettant les requêtes cross-domain.

**Credential Stuffing** : Utiliser des credentials volés d'autres sites pour tenter de se connecter.

**CSRF (Cross-Site Request Forgery)** : Attaque forçant un utilisateur authentifié à exécuter une action non désirée.

**CSP (Content Security Policy)** : Header HTTP définissant les sources autorisées pour scripts, styles, etc.

## D

**Dark Pattern** : Pattern UI trompeur ou manipulateur.

**DID (Decentralized Identifier)** : Identifiant décentralisé (Web3/blockchain).

## E

**Enum** : Type énuméré (ex: Role.USER, Role.ADMIN).

## F

**FIDO2** : Standard d'authentification sans mot de passe.

## H

**Hash** : Fonction à sens unique transformant une donnée en empreinte fixe.

**HMAC** : Hash avec clé secrète, utilisé pour signer les JWT.

## J

**JWT (JSON Web Token)** : Token signé contenant des claims (payload + signature).

**JWE (JSON Web Encryption)** : JWT chiffré (confidentialité).

## M

**Magic Link** : Lien unique envoyé par email pour connexion passwordless.

**Middleware** : Fonction intermédiaire traitant une requête avant le controller.

## O

**OAuth 2.0** : Protocole d'autorisation pour déléguer l'accès.

**OpenID Connect (OIDC)** : Couche d'authentification au-dessus d'OAuth 2.0.

**OTP (One-Time Password)** : Code à usage unique (SMS, email, TOTP).

## P

**Passkey** : WebAuthn niveau 3, successeur des mots de passe.

**Pepper** : Secret global ajouté aux mots de passe avant hashing.

**PKCE** : Proof Key for Code Exchange, sécurise OAuth pour SPA/mobile.

**Prisma** : ORM moderne pour Node.js/TypeScript.

## R

**RBAC (Role-Based Access Control)** : Contrôle d'accès basé sur les rôles.

**Rate Limiting** : Limitation du nombre de requêtes par période.

**Refresh Token** : Token long (7-30 jours) pour obtenir de nouveaux access tokens.

**RGPD** : Règlement Général sur la Protection des Données (Europe).

## S

**Salt** : Valeur aléatoire unique ajoutée au mot de passe avant hashing.

**Session** : Stockage côté serveur de l'état d'authentification.

**Session Fixation** : Attaque forçant l'utilisation d'un session ID contrôlé.

**Session Hijacking** : Vol d'un session ID ou token valide.

**SIM Swapping** : Transférer un numéro de téléphone vers une SIM contrôlée.

**SSO (Single Sign-On)** : Connexion unique pour accéder à plusieurs applications.

## T

**TOTP (Time-based OTP)** : Code à 6 chiffres valide 30 secondes (Google Authenticator).

**2FA (Two-Factor Authentication)** : Authentification à deux facteurs.

## W

**WebAuthn** : Standard W3C pour authentification forte (biométrie, clés hardware).

## X

**XSS (Cross-Site Scripting)** : Injection de scripts malveillants dans une page web.

## Z

**Zero Trust** : Principe de sécurité : ne jamais faire confiance, toujours vérifier.

**ZKP (Zero-Knowledge Proof)** : Prouver la connaissance d'un secret sans le révéler.

**Zustand** : Librairie de state management React, simple et performante.

---

[Retour au sommaire](../README.md)

