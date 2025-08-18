const logger = require('../config/logger');

const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  // Log error
  logger.error(`Error ${err.name}: ${err.message}`, {
    error: err,
    url: req.originalUrl,
    method: req.method,
    ip: req.ip,
    userAgent: req.get('User-Agent'),
    userId: req.user?.id,
    requestId: req.id
  });

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    const message = 'Resource not found';
    error = {
      name: 'CastError',
      message,
      statusCode: 404
    };
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue)[0];
    const value = err.keyValue[field];
    const message = `${field.charAt(0).toUpperCase() + field.slice(1)} '${value}' already exists`;
    error = {
      name: 'DuplicateError',
      message,
      statusCode: 400,
      field
    };
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors)
      .map(val => val.message)
      .join('. ');
    error = {
      name: 'ValidationError',
      message,
      statusCode: 400,
      errors: Object.values(err.errors).map(error => ({
        field: error.path,
        message: error.message,
        value: error.value
      }))
    };
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    const message = 'Invalid token';
    error = {
      name: 'JsonWebTokenError',
      message,
      statusCode: 401
    };
  }

  if (err.name === 'TokenExpiredError') {
    const message = 'Token expired';
    error = {
      name: 'TokenExpiredError',
      message,
      statusCode: 401,
      code: 'TOKEN_EXPIRED'
    };
  }

  // Multer errors (file upload)
  if (err.name === 'MulterError') {
    let message = 'File upload error';
    
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'File too large';
    } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      message = 'Unexpected field';
    }
    
    error = {
      name: 'MulterError',
      message,
      statusCode: 400
    };
  }

  // Stripe errors
  if (err.type && err.type.startsWith('Stripe')) {
    const message = err.message || 'Payment processing error';
    error = {
      name: 'StripeError',
      message,
      statusCode: err.statusCode || 400,
      code: err.code,
      decline_code: err.decline_code
    };
  }

  // Rate limiting error
  if (err.name === 'RateLimitError') {
    error = {
      name: 'RateLimitError',
      message: 'Too many requests, please try again later',
      statusCode: 429,
      retryAfter: err.retryAfter
    };
  }

  // Custom API errors
  if (err.isOperational || err.statusCode) {
    error.statusCode = err.statusCode || 500;
  }

  const statusCode = error.statusCode || 500;
  const message = error.message || 'Internal Server Error';

  // Prepare error response
  const errorResponse = {
    success: false,
    message,
    ...(error.code && { code: error.code }),
    ...(error.errors && { errors: error.errors }),
    ...(error.field && { field: error.field }),
    ...(error.retryAfter && { retryAfter: error.retryAfter }),
    ...(req.id && { requestId: req.id }),
    timestamp: new Date().toISOString()
  };

  // Add stack trace in development
  if (process.env.NODE_ENV === 'development') {
    errorResponse.stack = err.stack;
    errorResponse.originalError = {
      name: err.name,
      message: err.message,
      ...err
    };
  }

  // Don't expose sensitive information in production
  if (process.env.NODE_ENV === 'production' && statusCode === 500) {
    errorResponse.message = 'Something went wrong!';
  }

  res.status(statusCode).json(errorResponse);
};

module.exports = errorHandler;