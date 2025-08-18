const jwt = require('jsonwebtoken');
const User = require('../models/User');
const redis = require('../config/redis');
const logger = require('../config/logger');

// Verify JWT token
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. No token provided or invalid format.'
      });
    }

    const token = authHeader.substring(7); // Remove 'Bearer ' prefix

    // Check if token is blacklisted (for logout)
    const isBlacklisted = await redis.get(`blacklist:${token}`);
    if (isBlacklisted) {
      return res.status(401).json({
        success: false,
        message: 'Token has been invalidated.'
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Get user from database (excluding password)
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Token is valid but user not found.'
      });
    }

    // Check if user account is locked
    if (user.isLocked) {
      return res.status(423).json({
        success: false,
        message: 'Account is temporarily locked due to too many failed login attempts.'
      });
    }

    // Check if user is verified (for certain endpoints)
    if (!user.isVerified && req.path !== '/verify-email' && !req.path.includes('/resend-verification')) {
      return res.status(403).json({
        success: false,
        message: 'Please verify your email address to access this resource.'
      });
    }

    // Add user to request object
    req.user = user;
    req.token = token;

    next();
  } catch (error) {
    logger.error('Authentication error:', error);

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token has expired.',
        code: 'TOKEN_EXPIRED'
      });
    }

    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token.',
        code: 'INVALID_TOKEN'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Authentication failed.',
      ...(process.env.NODE_ENV === 'development' && { error: error.message })
    });
  }
};

// Optional authentication (doesn't fail if no token)
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next();
    }

    const token = authHeader.substring(7);
    
    // Check if token is blacklisted
    const isBlacklisted = await redis.get(`blacklist:${token}`);
    if (isBlacklisted) {
      return next();
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    
    if (user && !user.isLocked) {
      req.user = user;
      req.token = token;
    }
    
    next();
  } catch (error) {
    // Silent fail for optional auth
    next();
  }
};

// Check user roles
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions.'
      });
    }

    next();
  };
};

// Check if user owns resource or is admin
const authorizeOwnerOrAdmin = (resourceUserField = 'user') => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    // Admin can access any resource
    if (req.user.role === 'admin') {
      return next();
    }

    // For routes with resource ID in params
    if (req.params.id) {
      // This will be checked in the route handler where we have access to the resource
      req.checkOwnership = true;
      req.resourceUserField = resourceUserField;
      return next();
    }

    // For routes where user ID should match authenticated user
    if (req.params.userId && req.params.userId !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. You can only access your own resources.'
      });
    }

    next();
  };
};

// Rate limiting for sensitive operations
const sensitiveRateLimit = (maxAttempts = 5, windowMs = 15 * 60 * 1000) => {
  return async (req, res, next) => {
    try {
      const key = `sensitive:${req.ip}:${req.user?.id || 'anonymous'}`;
      const attempts = await redis.get(key);
      
      if (attempts && parseInt(attempts) >= maxAttempts) {
        return res.status(429).json({
          success: false,
          message: 'Too many attempts. Please try again later.',
          retryAfter: Math.ceil(windowMs / 1000)
        });
      }
      
      // Increment attempts counter
      const newAttempts = attempts ? parseInt(attempts) + 1 : 1;
      await redis.set(key, newAttempts.toString(), Math.ceil(windowMs / 1000));
      
      next();
    } catch (error) {
      logger.error('Sensitive rate limit error:', error);
      next(); // Continue on Redis errors
    }
  };
};

// Middleware to refresh token if close to expiry
const refreshTokenIfNeeded = async (req, res, next) => {
  try {
    if (!req.user || !req.token) {
      return next();
    }

    const decoded = jwt.decode(req.token);
    const now = Math.floor(Date.now() / 1000);
    const timeUntilExpiry = decoded.exp - now;
    
    // If token expires in less than 1 hour, generate a new one
    if (timeUntilExpiry < 3600) {
      const newToken = req.user.generateAuthToken();
      
      res.setHeader('X-New-Token', newToken);
      res.setHeader('X-Token-Refreshed', 'true');
      
      logger.info(`Token refreshed for user ${req.user.id}`);
    }
    
    next();
  } catch (error) {
    logger.error('Token refresh error:', error);
    next();
  }
};

// Check workspace access
const checkWorkspaceAccess = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Authentication required.'
    });
  }

  const requestedWorkspace = req.params.workspace || req.body.workspace || req.query.workspace;
  
  if (requestedWorkspace && requestedWorkspace !== 'all') {
    const hasWorkspaceAccess = req.user.workspaces.some(
      ws => ws.name === requestedWorkspace || ws._id.toString() === requestedWorkspace
    );
    
    if (!hasWorkspaceAccess && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied to requested workspace.'
      });
    }
  }
  
  next();
};

// Log user activity
const logActivity = (action) => {
  return (req, res, next) => {
    if (req.user) {
      // Log user activity for audit purposes
      logger.info(`User activity: ${req.user.id} performed ${action}`, {
        userId: req.user.id,
        email: req.user.email,
        action,
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        timestamp: new Date().toISOString()
      });
    }
    next();
  };
};

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  authorizeOwnerOrAdmin,
  sensitiveRateLimit,
  refreshTokenIfNeeded,
  checkWorkspaceAccess,
  logActivity
};