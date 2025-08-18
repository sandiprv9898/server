const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
    availableEndpoints: {
      api: '/api',
      health: '/health',
      auth: '/api/v1/auth',
      users: '/api/v1/users',
      flights: '/api/v1/flights',
      bookings: '/api/v1/bookings',
      admin: '/api/v1/admin'
    },
    documentation: '/api/docs',
    timestamp: new Date().toISOString()
  });
};

module.exports = notFound;