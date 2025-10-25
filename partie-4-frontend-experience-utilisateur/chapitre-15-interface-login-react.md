# Chapitre 15 : Créer une interface de login moderne avec React

## 📋 Dans ce chapitre

- Design UX/UI moderne
- Formulaires avec validation
- Gestion des erreurs et feedbacks
- Comparaison Next.js / Vue / Flutter
- Accessibilité et responsive design

---

## 15.1 Design UX/UI moderne

### 15.1.1 Principes de design

**✅ Les 7 règles d'or d'un bon formulaire de login :**

1. **Simplicité** : Seulement 2 champs (email + password)
2. **Clarté** : Labels visibles, pas de placeholders seuls
3. **Feedback immédiat** : Validation en temps réel
4. **Erreurs explicites** : Messages clairs et actionnables
5. **Accessibilité** : Navigation clavier, ARIA labels
6. **Sécurité visible** : HTTPS, icônes de sécurité
7. **Mobile-first** : Touch-friendly, grandes zones cliquables

### 15.1.2 Composant LoginForm complet

```tsx
// components/LoginForm.tsx
import { useState, FormEvent } from 'react';
import { Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

export function LoginForm() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
    const [isLoading, setIsLoading] = useState(false);
    const [generalError, setGeneralError] = useState('');
    
    const { login } = useAuth();
    
    // Validation en temps réel
    const validateEmail = (value: string) => {
        if (!value) return 'Email is required';
        if (!/\S+@\S+\.\S+/.test(value)) return 'Invalid email format';
        return '';
    };
    
    const validatePassword = (value: string) => {
        if (!value) return 'Password is required';
        if (value.length < 8) return 'Password must be at least 8 characters';
        return '';
    };
    
    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        
        // Validation finale
        const emailError = validateEmail(email);
        const passwordError = validatePassword(password);
        
        if (emailError || passwordError) {
            setErrors({ email: emailError, password: passwordError });
            return;
        }
        
        setIsLoading(true);
        setGeneralError('');
        
        try {
            await login(email, password);
            // Redirect handled by auth context
        } catch (error: any) {
            setGeneralError(error.message || 'Login failed. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };
    
    return (
        <div className="w-full max-w-md mx-auto p-6 bg-white rounded-lg shadow-lg">
            <div className="text-center mb-8">
                <h1 className="text-3xl font-bold text-gray-900">Welcome back</h1>
                <p className="text-gray-600 mt-2">Sign in to your account</p>
            </div>
            
            {generalError && (
                <div className="mb-4 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-red-800">{generalError}</p>
                </div>
            )}
            
            <form onSubmit={handleSubmit} className="space-y-6">
                {/* Email field */}
                <div>
                    <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                        Email address
                    </label>
                    <input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => {
                            setEmail(e.target.value);
                            setErrors(prev => ({ ...prev, email: '' }));
                        }}
                        onBlur={() => setErrors(prev => ({ ...prev, email: validateEmail(email) }))}
                        className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 transition ${
                            errors.email
                                ? 'border-red-300 focus:ring-red-500'
                                : 'border-gray-300 focus:ring-blue-500'
                        }`}
                        placeholder="you@example.com"
                        autoComplete="email"
                        disabled={isLoading}
                    />
                    {errors.email && (
                        <p className="mt-1 text-sm text-red-600">{errors.email}</p>
                    )}
                </div>
                
                {/* Password field */}
                <div>
                    <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                        Password
                    </label>
                    <div className="relative">
                        <input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => {
                                setPassword(e.target.value);
                                setErrors(prev => ({ ...prev, password: '' }));
                            }}
                            onBlur={() => setErrors(prev => ({ ...prev, password: validatePassword(password) }))}
                            className={`w-full px-4 py-3 border rounded-lg focus:outline-none focus:ring-2 transition pr-12 ${
                                errors.password
                                    ? 'border-red-300 focus:ring-red-500'
                                    : 'border-gray-300 focus:ring-blue-500'
                            }`}
                            placeholder="••••••••"
                            autoComplete="current-password"
                            disabled={isLoading}
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                            tabIndex={-1}
                        >
                            {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        </button>
                    </div>
                    {errors.password && (
                        <p className="mt-1 text-sm text-red-600">{errors.password}</p>
                    )}
                </div>
                
                {/* Remember me & Forgot password */}
                <div className="flex items-center justify-between">
                    <label className="flex items-center">
                        <input
                            type="checkbox"
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="ml-2 text-sm text-gray-700">Remember me</span>
                    </label>
                    
                    <a href="/forgot-password" className="text-sm text-blue-600 hover:text-blue-700">
                        Forgot password?
                    </a>
                </div>
                
                {/* Submit button */}
                <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                    {isLoading && <Loader2 className="w-5 h-5 animate-spin" />}
                    {isLoading ? 'Signing in...' : 'Sign in'}
                </button>
            </form>
            
            {/* Divider */}
            <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-300" />
                </div>
                <div className="relative flex justify-center text-sm">
                    <span className="px-2 bg-white text-gray-500">Or continue with</span>
                </div>
            </div>
            
            {/* Social login */}
            <div className="grid grid-cols-2 gap-4">
                <button className="flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition">
                    <img src="/google.svg" alt="Google" className="w-5 h-5" />
                    Google
                </button>
                <button className="flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition">
                    <img src="/github.svg" alt="GitHub" className="w-5 h-5" />
                    GitHub
                </button>
            </div>
            
            {/* Sign up link */}
            <p className="mt-6 text-center text-sm text-gray-600">
                Don't have an account?{' '}
                <a href="/register" className="text-blue-600 hover:text-blue-700 font-medium">
                    Sign up
                </a>
            </p>
        </div>
    );
}
```

---

## 15.2 Comparaison des frameworks

### 15.2.1 Next.js (React)

**✅ Avantages :**
- SSR/SSG built-in
- API routes intégrées
- File-based routing
- Optimisations automatiques

```tsx
// pages/login.tsx (Next.js App Router)
export default function LoginPage() {
    return (
        <main className="min-h-screen flex items-center justify-center bg-gray-50">
            <LoginForm />
        </main>
    );
}
```

### 15.2.2 Vue.js / Nuxt

```vue
<!-- components/LoginForm.vue -->
<template>
  <form @submit.prevent="handleSubmit" class="space-y-6">
    <div>
      <label for="email">Email</label>
      <input
        id="email"
        v-model="email"
        type="email"
        @blur="validateEmail"
        :class="{ 'border-red-500': errors.email }"
      />
      <p v-if="errors.email" class="text-red-600">{{ errors.email }}</p>
    </div>
    
    <button type="submit" :disabled="isLoading">
      {{ isLoading ? 'Signing in...' : 'Sign in' }}
    </button>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useAuth } from '@/composables/useAuth';

const email = ref('');
const password = ref('');
const errors = ref<{ email?: string; password?: string }>({});
const isLoading = ref(false);

const { login } = useAuth();

const validateEmail = () => {
  if (!/\S+@\S+\.\S+/.test(email.value)) {
    errors.value.email = 'Invalid email';
  } else {
    errors.value.email = '';
  }
};

const handleSubmit = async () => {
  isLoading.value = true;
  try {
    await login(email.value, password.value);
  } catch (error) {
    console.error(error);
  } finally {
    isLoading.value = false;
  }
};
</script>
```

### 15.2.3 Flutter (Mobile)

```dart
// lib/screens/login_screen.dart
class LoginScreen extends StatefulWidget {
  @override
  _LoginScreenState createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _isLoading = false;
  bool _obscurePassword = true;
  
  Future<void> _handleLogin() async {
    if (!_formKey.currentState!.validate()) return;
    
    setState(() => _isLoading = true);
    
    try {
      await AuthService.login(
        _emailController.text,
        _passwordController.text,
      );
      
      Navigator.pushReplacementNamed(context, '/dashboard');
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Login failed: ${e.toString()}')),
      );
    } finally {
      setState(() => _isLoading = false);
    }
  }
  
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text('Welcome back', style: Theme.of(context).textTheme.headline4),
                SizedBox(height: 32),
                
                // Email field
                TextFormField(
                  controller: _emailController,
                  keyboardType: TextInputType.emailAddress,
                  decoration: InputDecoration(
                    labelText: 'Email',
                    prefixIcon: Icon(Icons.email),
                  ),
                  validator: (value) {
                    if (value == null || value.isEmpty) return 'Required';
                    if (!value.contains('@')) return 'Invalid email';
                    return null;
                  },
                ),
                
                SizedBox(height: 16),
                
                // Password field
                TextFormField(
                  controller: _passwordController,
                  obscureText: _obscurePassword,
                  decoration: InputDecoration(
                    labelText: 'Password',
                    prefixIcon: Icon(Icons.lock),
                    suffixIcon: IconButton(
                      icon: Icon(_obscurePassword ? Icons.visibility : Icons.visibility_off),
                      onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    ),
                  ),
                  validator: (value) {
                    if (value == null || value.isEmpty) return 'Required';
                    if (value.length < 8) return 'Min 8 characters';
                    return null;
                  },
                ),
                
                SizedBox(height: 24),
                
                // Submit button
                ElevatedButton(
                  onPressed: _isLoading ? null : _handleLogin,
                  child: _isLoading
                      ? CircularProgressIndicator(color: Colors.white)
                      : Text('Sign in'),
                  style: ElevatedButton.styleFrom(
                    minimumSize: Size(double.infinity, 50),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
```

### 15.2.4 Tableau comparatif

| Critère | React/Next.js | Vue/Nuxt | Flutter |
|---------|---------------|----------|---------|
| **Courbe d'apprentissage** | 🟡 Moyenne | 🟢 Facile | 🟡 Moyenne |
| **Performance** | 🟢 Excellente | 🟢 Excellente | 🟢 Excellente (natif) |
| **Écosystème** | 🟢 Énorme | 🟢 Bon | 🟡 Croissant |
| **TypeScript** | ✅ Natif | ✅ Natif | ❌ Dart |
| **SSR** | ✅ Next.js | ✅ Nuxt | ❌ N/A |
| **Mobile** | 🟡 React Native | 🟡 Vue Native | ✅ Natif |
| **Web** | ✅ Excellent | ✅ Excellent | 🟡 Beta |

---

## 15.3 Accessibilité (a11y)

### 15.3.1 Labels et ARIA

```tsx
// ✅ Bon : Label visible + for/id
<label htmlFor="email" className="...">
    Email address
</label>
<input id="email" type="email" ... />

// ❌ Mauvais : Placeholder seul
<input type="email" placeholder="Email" />  // Pas de label !
```

### 15.3.2 Navigation clavier

```tsx
// Gestion du Enter pour soumettre
<form onSubmit={handleSubmit}>
    <input
        type="email"
        onKeyDown={(e) => {
            if (e.key === 'Enter') {
                handleSubmit(e);
            }
        }}
    />
</form>

// Tab order logique
<input tabIndex={1} />  // Email
<input tabIndex={2} />  // Password
<button tabIndex={3}>Login</button>
```

### 15.3.3 Screen readers

```tsx
// ARIA labels pour les lecteurs d'écran
<button
    onClick={() => setShowPassword(!showPassword)}
    aria-label={showPassword ? 'Hide password' : 'Show password'}
>
    <Eye />
</button>

// Live regions pour les erreurs
<div role="alert" aria-live="polite">
    {error && <p>{error}</p>}
</div>
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Simplicité** : Formulaire minimaliste (email + password)
2. **Feedback immédiat** : Validation en temps réel
3. **Erreurs claires** : Messages actionnables
4. **Responsive design** : Mobile-first
5. **Accessibilité** : Labels, ARIA, navigation clavier
6. **Frameworks** : Next.js excellent choix pour le web
7. **UX** : Loading states, disable pendant soumission

---

**Prochaine étape :** [Chapitre 16 - Gestion des états d'utilisateur](./chapitre-16-gestion-etats-utilisateur.md)

