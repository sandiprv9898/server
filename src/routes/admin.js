const express = require('express');
const { body, query, validationResult } = require('express-validator');
const User = require('../models/User');
const Flight = require('../models/Flight');
const Booking = require('../models/Booking');
const { authenticate, authorize, logActivity } = require('../middleware/auth');
const logger = require('../config/logger');

const router = express.Router();

// All admin routes require authentication and admin role
router.use(authenticate);
router.use(authorize('admin'));

// @route   GET /api/v1/admin/dashboard
// @desc    Get admin dashboard statistics
// @access  Private (Admin only)
router.get('/dashboard', async (req, res, next) => {
  try {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Get various statistics
    const [
      totalUsers,
      totalFlights,
      totalBookings,
      monthlyUsers,
      monthlyBookings,
      todayBookings,
      revenue,
      flightStats,
      bookingStats
    ] = await Promise.all([
      // Total counts
      User.countDocuments(),
      Flight.countDocuments({ isActive: true }),
      Booking.countDocuments(),
      
      // Monthly stats
      User.countDocuments({ createdAt: { $gte: startOfMonth } }),
      Booking.countDocuments({ createdAt: { $gte: startOfMonth } }),
      
      // Today stats
      Booking.countDocuments({ createdAt: { $gte: startOfDay } }),
      
      // Revenue statistics
      Booking.aggregate([
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$pricing.total' },
            monthlyRevenue: {
              $sum: {
                $cond: [
                  { $gte: ['$createdAt', startOfMonth] },
                  '$pricing.total',
                  0
                ]
              }
            },
            averageBookingValue: { $avg: '$pricing.total' }
          }
        }
      ]),
      
      // Flight statistics
      Flight.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ]),
      
      // Booking statistics
      Booking.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    const revenueData = revenue[0] || { totalRevenue: 0, monthlyRevenue: 0, averageBookingValue: 0 };

    // Format flight stats
    const flightStatusCounts = {};
    flightStats.forEach(stat => {
      flightStatusCounts[stat._id] = stat.count;
    });

    // Format booking stats
    const bookingStatusCounts = {};
    bookingStats.forEach(stat => {
      bookingStatusCounts[stat._id] = stat.count;
    });

    res.json({
      success: true,
      data: {
        overview: {
          totalUsers,
          totalFlights,
          totalBookings,
          monthlyUsers,
          monthlyBookings,
          todayBookings,
          ...revenueData
        },
        flightStats: flightStatusCounts,
        bookingStats: bookingStatusCounts
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/admin/users
// @desc    Get all users with pagination
// @access  Private (Admin only)
router.get('/users', async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search,
      role,
      isVerified,
      loyaltyTier
    } = req.query;

    // Build query
    const query = {};
    
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { 'loyaltyProgram.memberId': { $regex: search, $options: 'i' } }
      ];
    }
    
    if (role) query.role = role;
    if (isVerified !== undefined) query.isVerified = isVerified === 'true';
    if (loyaltyTier) query['loyaltyProgram.tier'] = loyaltyTier;

    // Build sort
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [users, totalCount] = await Promise.all([
      User.find(query)
        .select('-password -resetPasswordToken -resetPasswordExpire -emailVerificationToken')
        .sort(sort)
        .skip(skip)
        .limit(parseInt(limit)),
      User.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalCount / parseInt(limit)),
          totalResults: totalCount,
          hasNextPage: parseInt(page) < Math.ceil(totalCount / parseInt(limit)),
          hasPreviousPage: parseInt(page) > 1
        }
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   PUT /api/v1/admin/users/:id
// @desc    Update user (admin action)
// @access  Private (Admin only)
router.put('/users/:id', logActivity('admin-update-user'), async (req, res, next) => {
  try {
    const { role, isVerified, loyaltyProgram } = req.body;

    const updates = {};
    if (role !== undefined) updates.role = role;
    if (isVerified !== undefined) updates.isVerified = isVerified;
    if (loyaltyProgram) {
      if (loyaltyProgram.tier) updates['loyaltyProgram.tier'] = loyaltyProgram.tier;
      if (loyaltyProgram.miles !== undefined) updates['loyaltyProgram.miles'] = loyaltyProgram.miles;
      if (loyaltyProgram.upgradesAvailable !== undefined) {
        updates['loyaltyProgram.upgradesAvailable'] = loyaltyProgram.upgradesAvailable;
      }
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      updates,
      { new: true, runValidators: true }
    ).select('-password -resetPasswordToken -resetPasswordExpire -emailVerificationToken');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    logger.info(`Admin updated user: ${user.email}`, {
      adminId: req.user._id,
      adminEmail: req.user.email,
      targetUserId: user._id,
      targetUserEmail: user.email,
      updates: Object.keys(updates),
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'User updated successfully',
      data: { user }
    });

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/admin/flights
// @desc    Get all flights with pagination
// @access  Private (Admin only)
router.get('/flights', async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      sortBy = 'schedule.departure.date',
      sortOrder = 'asc',
      search,
      status,
      airline,
      origin,
      destination
    } = req.query;

    // Build query
    const query = {};
    
    if (search) {
      query.$or = [
        { flightNumber: { $regex: search, $options: 'i' } },
        { 'airline.name': { $regex: search, $options: 'i' } },
        { 'airline.code': { $regex: search, $options: 'i' } }
      ];
    }
    
    if (status) query.status = status;
    if (airline) query['airline.code'] = airline.toUpperCase();
    if (origin) query['route.origin.code'] = origin.toUpperCase();
    if (destination) query['route.destination.code'] = destination.toUpperCase();

    // Build sort
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [flights, totalCount] = await Promise.all([
      Flight.find(query)
        .sort(sort)
        .skip(skip)
        .limit(parseInt(limit))
        .populate('bookings', 'bookingReference status'),
      Flight.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: {
        flights,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalCount / parseInt(limit)),
          totalResults: totalCount,
          hasNextPage: parseInt(page) < Math.ceil(totalCount / parseInt(limit)),
          hasPreviousPage: parseInt(page) > 1
        }
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   POST /api/v1/admin/flights
// @desc    Create new flight
// @access  Private (Admin only)
router.post('/flights', logActivity('admin-create-flight'), async (req, res, next) => {
  try {
    const flightData = req.body;
    
    // Validate required fields
    const requiredFields = [
      'flightNumber', 'airline', 'aircraft', 'route', 'schedule', 'pricing'
    ];
    
    for (const field of requiredFields) {
      if (!flightData[field]) {
        return res.status(400).json({
          success: false,
          message: `${field} is required`
        });
      }
    }

    const flight = new Flight(flightData);
    await flight.save();

    logger.info(`Admin created flight: ${flight.flightNumber}`, {
      adminId: req.user._id,
      adminEmail: req.user.email,
      flightId: flight._id,
      flightNumber: flight.flightNumber,
      ip: req.ip
    });

    res.status(201).json({
      success: true,
      message: 'Flight created successfully',
      data: { flight }
    });

  } catch (error) {
    next(error);
  }
});

// @route   PUT /api/v1/admin/flights/:id
// @desc    Update flight
// @access  Private (Admin only)
router.put('/flights/:id', logActivity('admin-update-flight'), async (req, res, next) => {
  try {
    const flight = await Flight.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );

    if (!flight) {
      return res.status(404).json({
        success: false,
        message: 'Flight not found'
      });
    }

    // Notify connected clients about flight update
    const io = req.app.get('io');
    if (io) {
      io.to(`flight:${flight._id}`).emit('flightUpdate', {
        flightId: flight._id,
        flightNumber: flight.flightNumber,
        status: flight.status,
        delays: flight.delays,
        updatedAt: new Date()
      });
    }

    logger.info(`Admin updated flight: ${flight.flightNumber}`, {
      adminId: req.user._id,
      adminEmail: req.user.email,
      flightId: flight._id,
      flightNumber: flight.flightNumber,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Flight updated successfully',
      data: { flight }
    });

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/admin/bookings
// @desc    Get all bookings with pagination
// @access  Private (Admin only)
router.get('/bookings', async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search,
      status,
      startDate,
      endDate
    } = req.query;

    // Build query
    const query = {};
    
    if (search) {
      query.$or = [
        { bookingReference: { $regex: search, $options: 'i' } },
        { 'contactInfo.email': { $regex: search, $options: 'i' } }
      ];
    }
    
    if (status) query.status = status;
    
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    // Build sort
    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const skip = (parseInt(page) - 1) * parseInt(limit);

    const [bookings, totalCount] = await Promise.all([
      Booking.find(query)
        .sort(sort)
        .skip(skip)
        .limit(parseInt(limit))
        .populate([
          {
            path: 'flights.outbound flights.return',
            select: 'flightNumber airline route schedule status'
          },
          {
            path: 'user',
            select: 'firstName lastName email loyaltyProgram'
          }
        ]),
      Booking.countDocuments(query)
    ]);

    res.json({
      success: true,
      data: {
        bookings,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalCount / parseInt(limit)),
          totalResults: totalCount,
          hasNextPage: parseInt(page) < Math.ceil(totalCount / parseInt(limit)),
          hasPreviousPage: parseInt(page) > 1
        }
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   PUT /api/v1/admin/bookings/:id/status
// @desc    Update booking status
// @access  Private (Admin only)
router.put('/bookings/:id/status', 
  logActivity('admin-update-booking-status'),
  [
    body('status')
      .isIn(['pending', 'confirmed', 'checked-in', 'completed', 'cancelled', 'refunded'])
      .withMessage('Invalid booking status'),
    body('reason')
      .optional()
      .trim()
      .notEmpty()
      .withMessage('Reason is required for certain status changes')
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
      }

      const { status, reason } = req.body;

      const booking = await Booking.findById(req.params.id)
        .populate('user', 'firstName lastName email');

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      const oldStatus = booking.status;
      booking.status = status;

      // Add change record
      booking.changes.push({
        type: 'status-change',
        description: reason || `Status changed from ${oldStatus} to ${status}`,
        fee: 0,
        processedBy: req.user._id,
        oldValue: oldStatus,
        newValue: status
      });

      await booking.save();

      // Notify user via Socket.IO
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${booking.user._id}`).emit('bookingUpdate', {
          bookingId: booking._id,
          bookingReference: booking.bookingReference,
          status: booking.status,
          updatedAt: new Date()
        });
      }

      logger.info(`Admin updated booking status: ${booking.bookingReference}`, {
        adminId: req.user._id,
        adminEmail: req.user.email,
        bookingId: booking._id,
        bookingReference: booking.bookingReference,
        oldStatus,
        newStatus: status,
        reason,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Booking status updated successfully',
        data: { booking }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   GET /api/v1/admin/analytics
// @desc    Get analytics data
// @access  Private (Admin only)
router.get('/analytics', async (req, res, next) => {
  try {
    const { period = '30d', startDate, endDate } = req.query;

    let dateRange = {};
    const now = new Date();

    if (startDate && endDate) {
      dateRange = {
        $gte: new Date(startDate),
        $lte: new Date(endDate)
      };
    } else {
      switch (period) {
        case '7d':
          dateRange = { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) };
          break;
        case '30d':
          dateRange = { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) };
          break;
        case '90d':
          dateRange = { $gte: new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000) };
          break;
        case '1y':
          dateRange = { $gte: new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000) };
          break;
        default:
          dateRange = { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) };
      }
    }

    const [
      bookingTrends,
      revenueTrends,
      popularRoutes,
      userRegistrations,
      loyaltyTiers
    ] = await Promise.all([
      // Booking trends
      Booking.aggregate([
        { $match: { createdAt: dateRange } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
            revenue: { $sum: '$pricing.total' }
          }
        },
        { $sort: { _id: 1 } }
      ]),

      // Revenue trends
      Booking.aggregate([
        { $match: { createdAt: dateRange } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            revenue: { $sum: '$pricing.total' },
            bookings: { $sum: 1 },
            avgBookingValue: { $avg: '$pricing.total' }
          }
        },
        { $sort: { _id: 1 } }
      ]),

      // Popular routes
      Booking.aggregate([
        { $match: { createdAt: dateRange } },
        {
          $lookup: {
            from: 'flights',
            localField: 'flights.outbound',
            foreignField: '_id',
            as: 'flight'
          }
        },
        { $unwind: '$flight' },
        {
          $group: {
            _id: {
              origin: '$flight.route.origin.code',
              destination: '$flight.route.destination.code'
            },
            bookings: { $sum: 1 },
            revenue: { $sum: '$pricing.total' }
          }
        },
        { $sort: { bookings: -1 } },
        { $limit: 10 }
      ]),

      // User registrations
      User.aggregate([
        { $match: { createdAt: dateRange } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ]),

      // Loyalty tier distribution
      User.aggregate([
        {
          $group: {
            _id: '$loyaltyProgram.tier',
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    res.json({
      success: true,
      data: {
        bookingTrends,
        revenueTrends,
        popularRoutes,
        userRegistrations,
        loyaltyTiers
      }
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;