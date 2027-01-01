import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { getConfig } from './config/env.js';
import { getDBStatus } from './config/db.js';
import { sendSuccess, sendError } from './utils/apiResponse.js';
import {
  requestContextMiddleware,
  nosqlInjectionGuard,
} from './middleware/requestContextMiddleware.js';
import { createRateLimiter } from './middleware/rateLimitMiddleware.js';
import { notFoundHandler, errorHandler } from './middleware/errorMiddleware.js';
import { createAuthRouter } from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import departmentRoutes from './routes/departmentRoutes.js';
import supplierRoutes from './routes/supplierRoutes.js';
import productRoutes from './routes/productRoutes.js';
import budgetRoutes from './routes/budgetRoutes.js';
import purchaseRequestRoutes from './routes/purchaseRequestRoutes.js';
import quotationRoutes from './routes/quotationRoutes.js';
import purchaseOrderRoutes from './routes/purchaseOrderRoutes.js';
import goodsReceiptRoutes from './routes/goodsReceiptRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import auditLogRoutes from './routes/auditLogRoutes.js';

export function createApp(overrideConfig = null) {
  const config = overrideConfig || getConfig();
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  // Correlation ID & HTTP security headers
  app.use(requestContextMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    })
  );

  // Secure CORS configuration
  const allowedOriginSet = new Set(config.clientOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser requests (health checks, server-to-server, CLI)
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOriginSet.has(normalized)) {
          return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
      exposedHeaders: ['X-Request-Id', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
      maxAge: 600,
    })
  );

  // Request parsing with configurable body size limits
  app.use(express.json({ limit: config.requestBodyLimit }));
  app.use(express.urlencoded({ extended: false, limit: config.requestBodyLimit }));

  // Guard against MongoDB operator & prototype-pollution keys
  app.use(nosqlInjectionGuard);

  // HTTP request logging (never logs headers/bodies/tokens)
  if (!config.isTest) {
    morgan.token('pathname', req => req.originalUrl.split('?')[0]);
    const morganFormat = config.isProduction
      ? ':method :pathname :status :res[content-length] - :response-time ms'
      : ':method :pathname :status - :response-time ms';
    app.use(morgan(morganFormat));
  }

  app.use(config.apiPrefix, (_req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  // General API rate limiting
  const apiRateLimiter = createRateLimiter({
    windowMs: config.rateLimit.windowMs,
    maxRequests: config.rateLimit.maxRequests,
    message: 'Too many API requests. Please try again later.',
    skip: (req) => req.path === '/health',
  });

  // Stricter rate limiting for authentication endpoints
  const authRateLimiter = createRateLimiter({
    windowMs: config.authRateLimit.windowMs,
    maxRequests: config.authRateLimit.maxRequests,
    message: 'Too many authentication attempts. Please try again later.',
  });

  // Root endpoint
  app.get('/', (_req, res) => {
    return sendSuccess(res, {
      message: 'Smart Procurement & Purchase Order Management System API',
      data: {
        service: 'smart-procurement-backend',
        version: '2.0.0',
        phase: 2,
        apiBasePath: config.apiPrefix,
        healthCheck: '/api/health',
      },
    });
  });

  // Health check endpoint (no sensitive configuration or credentials exposed)
  app.get('/api/health', (_req, res) => {
    const dbStatus = getDBStatus();
    const isHealthy = dbStatus.isConnected;

    const payload = {
      status: isHealthy ? 'healthy' : 'degraded',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      database: {
        status: dbStatus.state,
        connected: dbStatus.isConnected,
      },
    };

    if (!isHealthy) {
      return sendError(res, {
        statusCode: 503,
        message: 'Service degraded: database is not connected.',
        errors: [],
        code: 'DATABASE_DISCONNECTED',
      });
    }

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Service is healthy.',
      data: payload,
    });
  });

  // Apply general rate limiting to versioned API
  app.use(config.apiPrefix, apiRateLimiter);

  // Phase 1 & Phase 2 API routes (all 17 modules)
  app.use(`${config.apiPrefix}/auth`, createAuthRouter({ authRateLimiter }));
  app.use(`${config.apiPrefix}/users`, userRoutes);
  app.use(`${config.apiPrefix}/departments`, departmentRoutes);
  app.use(`${config.apiPrefix}/suppliers`, supplierRoutes);
  app.use(`${config.apiPrefix}/products`, productRoutes);
  app.use(`${config.apiPrefix}/budgets`, budgetRoutes);
  app.use(`${config.apiPrefix}/purchase-requests`, purchaseRequestRoutes);
  app.use(`${config.apiPrefix}/quotations`, quotationRoutes);
  app.use(`${config.apiPrefix}/purchase-orders`, purchaseOrderRoutes);
  app.use(`${config.apiPrefix}/goods-receipts`, goodsReceiptRoutes);
  app.use(`${config.apiPrefix}/inventory`, inventoryRoutes);
  app.use(`${config.apiPrefix}/invoices`, invoiceRoutes);
  app.use(`${config.apiPrefix}/payments`, paymentRoutes);
  app.use(`${config.apiPrefix}/notifications`, notificationRoutes);
  app.use(`${config.apiPrefix}/dashboard`, dashboardRoutes);
  app.use(`${config.apiPrefix}/reports`, reportRoutes);
  app.use(`${config.apiPrefix}/audit-logs`, auditLogRoutes);

  // 404 & centralized error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
