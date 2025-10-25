// ============================================
// EXEMPLE COMPLET BACKEND
// Stack: Node.js + Express + Prisma + TypeScript
// ============================================

// ============== 1. Configuration ==============

// .env
/*
DATABASE_URL="postgresql://user:password@localhost:5432/authdb"
JWT_SECRET="your-super-secret-key-change-in-production"
JWT_REFRESH_SECRET="another-secret-key"
FRONTEND_URL="http://localhost:3000"
PORT=3001
*/

// ============== 2. Prisma Schema ==============

// prisma/schema.prisma
/*
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  name         String
  passwordHash String   @map("password_hash")
  role         Role     @default(USER)
  isActive     Boolean  @default(true) @map("is_active")
  
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  lastLoginAt  DateTime? @map("last_login_at")
  
  refreshTokens RefreshToken[]
  loginLogs     LoginLog[]

  @@map("users")
}

model RefreshToken {
  id        String   @id @default(uuid())
  token     String   @unique
  userId    String   @map("user_id")
  expiresAt DateTime @map("expires_at")
  createdAt DateTime @default(now()) @map("created_at")
  revokedAt DateTime? @map("revoked_at")
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("refresh_tokens")
}

model LoginLog {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  ipAddress String   @map("ip_address")
  userAgent String   @map("user_agent")
  success   Boolean
  timestamp DateTime @default(now())
  
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("login_logs")
}

enum Role {
  USER
  ADMIN
}
*/

// ============== 3. Types ==============

import express, { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { PrismaClient, User } from '@prisma/client';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

const prisma = new PrismaClient();

// Extend Express Request
declare global {
    namespace Express {
        interface Request {
            user?: {
                userId: string;
                email: string;
                role: string;
            };
        }
    }
}

// ============== 4. Utils ==============

// JWT utilities
const JWT_SECRET = process.env.JWT_SECRET!;
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET!;

interface JWTPayload {
    userId: string;
    email: string;
    role: string;
}

function generateAccessToken(user: User): string {
    return jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '15m' }
    );
}

async function generateRefreshToken(userId: string): Promise<string> {
    const token = jwt.sign({ userId }, JWT_REFRESH_SECRET, { expiresIn: '7d' });
    
    await prisma.refreshToken.create({
        data: {
            token,
            userId,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        }
    });
    
    return token;
}

function verifyAccessToken(token: string): JWTPayload {
    return jwt.verify(token, JWT_SECRET) as JWTPayload;
}

// ============== 5. Middleware ==============

// Authentication middleware
async function authMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
        const token = req.cookies.accessToken || req.headers.authorization?.split(' ')[1];
        
        if (!token) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        
        const payload = verifyAccessToken(token);
        req.user = payload;
        
        next();
    } catch (error) {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}

// Rate limiter
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: 'Too many login attempts. Please try again later.'
});

// ============== 6. Services ==============

class AuthService {
    async register(email: string, password: string, name: string) {
        const existingUser = await prisma.user.findUnique({ where: { email } });
        
        if (existingUser) {
            throw new Error('Email already in use');
        }
        
        const passwordHash = await bcrypt.hash(password, 12);
        
        const user = await prisma.user.create({
            data: { email, name, passwordHash },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                createdAt: true
            }
        });
        
        return user;
    }
    
    async login(email: string, password: string, ipAddress: string, userAgent: string) {
        const user = await prisma.user.findUnique({ where: { email } });
        
        if (!user) {
            await this.logFailedLogin(email, ipAddress, userAgent);
            throw new Error('Invalid credentials');
        }
        
        const isValid = await bcrypt.compare(password, user.passwordHash);
        
        if (!isValid) {
            await this.logFailedLogin(email, ipAddress, userAgent);
            throw new Error('Invalid credentials');
        }
        
        await prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() }
        });
        
        await prisma.loginLog.create({
            data: {
                userId: user.id,
                ipAddress,
                userAgent,
                success: true
            }
        });
        
        return user;
    }
    
    private async logFailedLogin(email: string, ipAddress: string, userAgent: string) {
        console.warn(`Failed login: ${email} from ${ipAddress}`);
    }
}

const authService = new AuthService();

// ============== 7. Controllers ==============

const authController = {
    async register(req: Request, res: Response) {
        try {
            const { email, password, name } = req.body;
            
            const user = await authService.register(email, password, name);
            
            const accessToken = generateAccessToken(user as User);
            const refreshToken = await generateRefreshToken(user.id);
            
            res.cookie('accessToken', accessToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 15 * 60 * 1000
            });
            
            res.cookie('refreshToken', refreshToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 7 * 24 * 60 * 60 * 1000,
                path: '/api/auth/refresh'
            });
            
            res.status(201).json({ message: 'Registration successful', user });
        } catch (error: any) {
            res.status(400).json({ error: error.message });
        }
    },
    
    async login(req: Request, res: Response) {
        try {
            const { email, password } = req.body;
            const ipAddress = req.ip || 'unknown';
            const userAgent = req.get('user-agent') || 'unknown';
            
            const user = await authService.login(email, password, ipAddress, userAgent);
            
            const accessToken = generateAccessToken(user);
            const refreshToken = await generateRefreshToken(user.id);
            
            res.cookie('accessToken', accessToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 15 * 60 * 1000
            });
            
            res.cookie('refreshToken', refreshToken, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'strict',
                maxAge: 7 * 24 * 60 * 60 * 1000,
                path: '/api/auth/refresh'
            });
            
            res.json({ message: 'Login successful', user });
        } catch (error: any) {
            res.status(401).json({ error: 'Invalid credentials' });
        }
    },
    
    logout(req: Request, res: Response) {
        const refreshToken = req.cookies.refreshToken;
        
        if (refreshToken) {
            prisma.refreshToken.updateMany({
                where: { token: refreshToken },
                data: { revokedAt: new Date() }
            }).catch(console.error);
        }
        
        res.clearCookie('accessToken');
        res.clearCookie('refreshToken', { path: '/api/auth/refresh' });
        
        res.json({ message: 'Logout successful' });
    },
    
    async getMe(req: Request, res: Response) {
        try {
            const userId = req.user!.userId;
            
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    role: true,
                    createdAt: true
                }
            });
            
            res.json({ user });
        } catch (error) {
            res.status(404).json({ error: 'User not found' });
        }
    }
};

// ============== 8. Routes ==============

const app = express();

// Middleware global
app.use(helmet());
app.use(cors({
    origin: process.env.FRONTEND_URL,
    credentials: true
}));
app.use(express.json());
app.use(cookieParser());

// Routes
app.post('/api/auth/register', authController.register);
app.post('/api/auth/login', loginLimiter, authController.login);
app.post('/api/auth/logout', authController.logout);
app.get('/api/auth/me', authMiddleware, authController.getMe);

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Start server
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`✅ Server running on port ${PORT}`);
});

export default app;

