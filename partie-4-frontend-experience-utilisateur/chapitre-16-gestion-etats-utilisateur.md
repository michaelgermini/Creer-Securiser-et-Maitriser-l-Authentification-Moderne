# Chapitre 16 : Gestion des états d'utilisateur

## 📋 Dans ce chapitre

- Context API vs Redux vs Zustand
- Persistance de la session
- Refresh automatique des tokens
- Routes protégées
- État global d'authentification

---

## 16.1 Solutions de state management

### 16.1.1 Context API (React natif)

**✅ Avantages :** Natif, simple, pas de dépendance
**❌ Inconvénients :** Re-renders excessifs, pas de devtools

```tsx
// contexts/AuthContext.tsx
import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
    id: string;
    email: string;
    name: string;
    role: string;
}

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
    isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    
    useEffect(() => {
        checkAuth();
    }, []);
    
    async function checkAuth() {
        try {
            const response = await fetch('/api/auth/me', {
                credentials: 'include'
            });
            
            if (response.ok) {
                const data = await response.json();
                setUser(data.user);
            }
        } catch (error) {
            console.error('Auth check failed:', error);
        } finally {
            setIsLoading(false);
        }
    }
    
    async function login(email: string, password: string) {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email, password })
        });
        
        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.error || 'Login failed');
        }
        
        const data = await response.json();
        setUser(data.user);
    }
    
    function logout() {
        fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include'
        });
        setUser(null);
    }
    
    return (
        <AuthContext.Provider value={{
            user,
            isLoading,
            login,
            logout,
            isAuthenticated: !!user
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within AuthProvider');
    }
    return context;
}
```

### 16.1.2 Zustand (Recommandé)

**✅ Avantages :** Simple, performant, devtools, pas de boilerplate
**❌ Inconvénients :** Moins connu que Redux

```tsx
// store/authStore.ts
import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';

interface User {
    id: string;
    email: string;
    name: string;
    role: string;
}

interface AuthState {
    user: User | null;
    accessToken: string | null;
    isLoading: boolean;
    
    // Actions
    setUser: (user: User | null) => void;
    setAccessToken: (token: string | null) => void;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
    checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
    devtools(
        persist(
            (set, get) => ({
                user: null,
                accessToken: null,
                isLoading: false,
                
                setUser: (user) => set({ user }),
                
                setAccessToken: (token) => set({ accessToken: token }),
                
                login: async (email, password) => {
                    set({ isLoading: true });
                    
                    try {
                        const response = await fetch('/api/auth/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ email, password })
                        });
                        
                        if (!response.ok) {
                            throw new Error('Login failed');
                        }
                        
                        const data = await response.json();
                        
                        set({
                            user: data.user,
                            accessToken: data.accessToken
                        });
                    } finally {
                        set({ isLoading: false });
                    }
                },
                
                logout: () => {
                    fetch('/api/auth/logout', {
                        method: 'POST',
                        credentials: 'include'
                    });
                    
                    set({ user: null, accessToken: null });
                },
                
                checkAuth: async () => {
                    set({ isLoading: true });
                    
                    try {
                        const response = await fetch('/api/auth/me', {
                            credentials: 'include'
                        });
                        
                        if (response.ok) {
                            const data = await response.json();
                            set({ user: data.user });
                        }
                    } catch (error) {
                        console.error('Auth check failed:', error);
                    } finally {
                        set({ isLoading: false });
                    }
                }
            }),
            {
                name: 'auth-storage',
                partialize: (state) => ({ user: state.user })  // Persister seulement le user
            }
        )
    )
);

// Usage dans un composant
function Dashboard() {
    const { user, logout } = useAuthStore();
    
    return (
        <div>
            <h1>Welcome, {user?.name}</h1>
            <button onClick={logout}>Logout</button>
        </div>
    );
}
```

### 16.1.3 Redux Toolkit (Pour grandes apps)

```tsx
// store/authSlice.ts
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';

interface User {
    id: string;
    email: string;
    name: string;
}

interface AuthState {
    user: User | null;
    isLoading: boolean;
    error: string | null;
}

const initialState: AuthState = {
    user: null,
    isLoading: false,
    error: null
};

export const login = createAsyncThunk(
    'auth/login',
    async ({ email, password }: { email: string; password: string }) => {
        const response = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email, password })
        });
        
        if (!response.ok) {
            throw new Error('Login failed');
        }
        
        return response.json();
    }
);

const authSlice = createSlice({
    name: 'auth',
    initialState,
    reducers: {
        logout: (state) => {
            state.user = null;
        },
        setUser: (state, action: PayloadAction<User>) => {
            state.user = action.payload;
        }
    },
    extraReducers: (builder) => {
        builder
            .addCase(login.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(login.fulfilled, (state, action) => {
                state.isLoading = false;
                state.user = action.payload.user;
            })
            .addCase(login.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.error.message || 'Login failed';
            });
    }
});

export const { logout, setUser } = authSlice.actions;
export default authSlice.reducer;
```

---

## 16.2 Routes protégées

### 16.2.1 HOC ProtectedRoute

```tsx
// components/ProtectedRoute.tsx
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

interface ProtectedRouteProps {
    children: React.ReactNode;
    requiredRole?: string;
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
    const { user, isLoading } = useAuthStore();
    
    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
            </div>
        );
    }
    
    if (!user) {
        return <Navigate to="/login" replace />;
    }
    
    if (requiredRole && user.role !== requiredRole) {
        return <Navigate to="/unauthorized" replace />;
    }
    
    return <>{children}</>;
}

// Utilisation dans App.tsx
import { BrowserRouter, Routes, Route } from 'react-router-dom';

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                
                <Route path="/dashboard" element={
                    <ProtectedRoute>
                        <Dashboard />
                    </ProtectedRoute>
                } />
                
                <Route path="/admin" element={
                    <ProtectedRoute requiredRole="ADMIN">
                        <AdminPanel />
                    </ProtectedRoute>
                } />
            </Routes>
        </BrowserRouter>
    );
}
```

### 16.2.2 Next.js Middleware

```typescript
// middleware.ts (Next.js 13+)
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const token = request.cookies.get('accessToken')?.value;
    
    // Pages protégées
    const protectedPaths = ['/dashboard', '/profile', '/settings'];
    const isProtectedPath = protectedPaths.some(path =>
        request.nextUrl.pathname.startsWith(path)
    );
    
    if (isProtectedPath && !token) {
        return NextResponse.redirect(new URL('/login', request.url));
    }
    
    return NextResponse.next();
}

export const config = {
    matcher: ['/dashboard/:path*', '/profile/:path*', '/settings/:path*']
};
```

---

## 16.3 Refresh automatique des tokens

### 16.3.1 Axios Interceptor

```typescript
// utils/api.ts
import axios from 'axios';
import { useAuthStore } from '../store/authStore';

const api = axios.create({
    baseURL: '/api',
    withCredentials: true
});

let isRefreshing = false;
let refreshSubscribers: ((token: string) => void)[] = [];

function onRefreshed(token: string) {
    refreshSubscribers.forEach(callback => callback(token));
    refreshSubscribers = [];
}

function subscribeTokenRefresh(callback: (token: string) => void) {
    refreshSubscribers.push(callback);
}

// Request interceptor : Ajouter le token
api.interceptors.request.use((config) => {
    const token = useAuthStore.getState().accessToken;
    
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    
    return config;
});

// Response interceptor : Refresh automatique
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        
        if (error.response?.status === 401 && !originalRequest._retry) {
            if (isRefreshing) {
                // Un refresh est déjà en cours, attendre
                return new Promise((resolve) => {
                    subscribeTokenRefresh((token) => {
                        originalRequest.headers.Authorization = `Bearer ${token}`;
                        resolve(api(originalRequest));
                    });
                });
            }
            
            originalRequest._retry = true;
            isRefreshing = true;
            
            try {
                const response = await axios.post(
                    '/api/auth/refresh',
                    {},
                    { withCredentials: true }
                );
                
                const newAccessToken = response.data.accessToken;
                useAuthStore.getState().setAccessToken(newAccessToken);
                
                isRefreshing = false;
                onRefreshed(newAccessToken);
                
                originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
                return api(originalRequest);
            } catch (refreshError) {
                isRefreshing = false;
                useAuthStore.getState().logout();
                window.location.href = '/login';
                return Promise.reject(refreshError);
            }
        }
        
        return Promise.reject(error);
    }
);

export default api;
```

---

## 📝 Résumé du chapitre

✅ **Ce qu'il faut retenir :**

1. **Zustand** : Excellent choix pour la plupart des apps
2. **Context API** : Suffisant pour petites apps
3. **Redux** : Pour apps très complexes
4. **Routes protégées** : HOC ou middleware
5. **Refresh automatique** : Axios interceptor
6. **Persistance** : Zustand persist middleware
7. **Loading states** : Toujours afficher un loader

---

**Prochaine étape :** [Chapitre 17 - Réinitialisation et changement de mot de passe](./chapitre-17-reinitialisation-mot-de-passe.md)

