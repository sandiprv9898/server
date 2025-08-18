require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');
const { Server } = require('socket.io');

// Import configurations and utilities
const database = require('./config/database');
const logger = require('./config/logger');
const redis = require('./config/redis');

// Import middleware
const errorHandler = require('./middleware/errorHandler');
const notFound = require('./middleware/notFound');
const authMiddleware = require('./middleware/auth');

// Import routes
const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const flightRoutes = require('./routes/flights');
const bookingRoutes = require('./routes/bookings');
const adminRoutes = require('./routes/admin');

class Server {
  constructor() {
    this.app = express();
    this.server = createServer(this.app);
    this.io = new Server(this.server, {
      cors: {
        origin: process.env.CORS_ORIGIN || "http://localhost:3073",
        methods: ["GET", "POST"]
      }
    });
    this.port = process.env.PORT || 3071;
    
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandling();
    this.initializeSocketIO();
  }

  initializeMiddleware() {
    // Security middleware
    this.app.use(helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: false
    }));

    // CORS configuration
    this.app.use(cors({
      origin: process.env.CORS_ORIGIN || "http://localhost:3073",
      credentials: true,
      optionsSuccessStatus: 200
    }));

    // Compression middleware
    this.app.use(compression());

    // Rate limiting
    const limiter = rateLimit({
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
      max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
      message: {
        error: 'Too many requests from this IP, please try again later.',
        retryAfter: Math.ceil((parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 900000) / 1000)
      },
      standardHeaders: true,
      legacyHeaders: false,
      // Skip successful requests to static resources
      skip: (req) => req.method === 'GET' && req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg)$/)
    });

    this.app.use('/api', limiter);

    // Logging middleware
    this.app.use(morgan('combined', {
      stream: logger.stream,
      skip: (req, res) => {
        // Skip logging for health checks and static assets in production
        if (process.env.NODE_ENV === 'production') {
          return req.path === '/health' || 
                 req.path === '/api/health' ||
                 req.path.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg)$/);
        }
        return false;
      }
    }));

    // Body parsing middleware
    this.app.use(express.json({ 
      limit: '10mb',
      verify: (req, res, buf) => {
        // Store raw body for Stripe webhook verification
        if (req.path === '/api/webhooks/stripe') {
          req.rawBody = buf;
        }
      }
    }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Trust proxy for accurate IP addresses
    this.app.set('trust proxy', 1);

    // Add request ID for tracking
    this.app.use((req, res, next) => {
      req.id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      res.setHeader('X-Request-ID', req.id);
      next();
    });

    // Add response time header
    this.app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - start;
        res.setHeader('X-Response-Time', `${duration}ms`);
      });
      next();
    });
  }

  initializeRoutes() {
    // Health check endpoint
    this.app.get('/health', (req, res) => {
      res.status(200).json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV,
        version: process.env.npm_package_version || '1.0.0',
        services: {
          database: database ? 'connected' : 'disconnected',
          redis: redis.isConnected() ? 'connected' : 'disconnected'
        }
      });
    });

    // API documentation
    this.app.get('/api', (req, res) => {
      res.json({
        name: 'FlightBook API',
        version: process.env.npm_package_version || '1.0.0',
        description: 'Comprehensive flight booking backend API',
        documentation: '/api/docs',
        endpoints: {
          auth: '/api/auth',
          users: '/api/users',
          flights: '/api/flights',
          bookings: '/api/bookings',
          admin: '/api/admin'
        }
      });
    });

    // API routes
    const apiVersion = process.env.API_VERSION || 'v1';
    const apiPrefix = `/api/${apiVersion}`;

    this.app.use(`${apiPrefix}/auth`, authRoutes);
    this.app.use(`${apiPrefix}/users`, userRoutes);
    this.app.use(`${apiPrefix}/flights`, flightRoutes);
    this.app.use(`${apiPrefix}/bookings`, bookingRoutes);
    this.app.use(`${apiPrefix}/admin`, adminRoutes);

    // Root redirect
    this.app.get('/', (req, res) => {
      res.redirect('/api');
    });
  }

  initializeErrorHandling() {
    // 404 handler
    this.app.use(notFound);
    
    // Global error handler
    this.app.use(errorHandler);

    // Uncaught exception handler
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception:', error);
      this.gracefulShutdown('SIGTERM');
    });

    // Unhandled promise rejection handler
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
      this.gracefulShutdown('SIGTERM');
    });

    // Graceful shutdown handlers
    process.on('SIGTERM', () => this.gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => this.gracefulShutdown('SIGINT'));
  }

  initializeSocketIO() {
    // Socket.IO middleware for authentication
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token;
        if (token) {
          // Verify JWT token here
          const jwt = require('jsonwebtoken');
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          socket.userId = decoded.id;
        }
        next();
      } catch (error) {
        next(error);
      }
    });

    // Socket.IO connection handling
    this.io.on('connection', (socket) => {
      logger.info(`Client connected: ${socket.id}${socket.userId ? ` (User: ${socket.userId})` : ''}`);

      // Join user-specific room for notifications
      if (socket.userId) {
        socket.join(`user:${socket.userId}`);
      }

      // Handle flight tracking
      socket.on('track-flight', (flightId) => {
        socket.join(`flight:${flightId}`);
        logger.info(`Client ${socket.id} tracking flight: ${flightId}`);
      });

      // Handle booking tracking
      socket.on('track-booking', (bookingId) => {
        socket.join(`booking:${bookingId}`);
        logger.info(`Client ${socket.id} tracking booking: ${bookingId}`);
      });

      // Handle disconnect
      socket.on('disconnect', (reason) => {
        logger.info(`Client disconnected: ${socket.id}, reason: ${reason}`);
      });
    });

    // Store io instance for use in other modules
    this.app.set('io', this.io);
  }

  async gracefulShutdown(signal) {
    logger.info(`${signal} received. Shutting down gracefully...`);
    
    // Close server
    this.server.close(() => {
      logger.info('HTTP server closed');
    });

    // Close Socket.IO
    this.io.close(() => {
      logger.info('Socket.IO server closed');
    });

    // Close database connection
    if (database) {
      await database.disconnect();
    }

    // Close Redis connection
    if (redis) {
      await redis.disconnect();
    }

    logger.info('Graceful shutdown completed');
    process.exit(0);
  }

  start() {
    this.server.listen(this.port, () => {
      logger.info(`🚀 Server running on port ${this.port}`);
      logger.info(`📝 API documentation: http://localhost:${this.port}/api`);
      logger.info(`🏥 Health check: http://localhost:${this.port}/health`);
      logger.info(`🌍 Environment: ${process.env.NODE_ENV}`);
      
      if (process.env.NODE_ENV === 'development') {
        logger.info(`🔗 Frontend URL: ${process.env.CORS_ORIGIN}`);
      }
    });

    return this.server;
  }
}

// Start server if this file is run directly
if (require.main === module) {
  const server = new Server();
  server.start();
}

module.exports = Server;