const express = require('express');
const router = express.Router();
const CompletedBooking = require('../models/CompletedBooking');
const BookingSession = require('../models/BookingSession');
const { authenticate } = require('../middleware/auth');
const { body, param, validationResult } = require('express-validator');
const logger = require('../config/logger');

// Middleware for input validation
const validateCompletedBooking = [
  body('sessionId').isString().notEmpty(),
  body('bookingReference').isString().notEmpty(),
  body('flight').isObject(),
  body('passengers').isArray(),
  body('contact').isObject(),
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        success: false, 
        errors: errors.array() 
      });
    }
    next();
  }
];

// Complete booking from session
router.post('/', authenticate, validateCompletedBooking, async (req, res) => {
  try {
    const userId = req.user?.id || null;
    const { sessionId, bookingReference, ...bookingData } = req.body;

    // Verify session exists and belongs to user
    const session = await BookingSession.findActiveSession(sessionId, userId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }

    // Create completed booking
    const completedBooking = new CompletedBooking({
      bookingId: `FB${Date.now().toString().slice(-6)}`,
      bookingReference,
      userId,
      sessionId,
      ...bookingData,
      status: 'confirmed',
      confirmedAt: new Date(),
      metadata: {
        userAgent: req.get('User-Agent'),
        ipAddress: req.ip,
        language: req.get('Accept-Language')
      }
    });

    await completedBooking.save();

    // Mark session as completed
    session.status = 'completed';
    await session.save();

    logger.info(`Booking completed: ${bookingReference} for user ${userId}`);

    res.json({
      success: true,
      booking: {
        bookingId: completedBooking.bookingId,
        bookingReference: completedBooking.bookingReference,
        status: completedBooking.status,
        confirmedAt: completedBooking.confirmedAt
      }
    });

  } catch (error) {
    logger.error('Complete booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete booking',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get user's booking history
router.get('/history', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    const limit = parseInt(req.query.limit) || 20;
    const offset = parseInt(req.query.offset) || 0;

    const bookings = await CompletedBooking.findUserBookings(userId, limit)
      .skip(offset)
      .select('-payment.cardNumber -payment.cvv'); // Exclude sensitive data

    const total = await CompletedBooking.countDocuments({ userId });

    res.json({
      success: true,
      bookings,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + bookings.length < total
      }
    });

  } catch (error) {
    logger.error('Get booking history error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve booking history'
    });
  }
});

// Get specific booking by reference
router.get('/:bookingReference', authenticate, async (req, res) => {
  try {
    const { bookingReference } = req.params;
    const userId = req.user.id;

    const booking = await CompletedBooking.findByReference(bookingReference);
    
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check if user owns this booking or is admin
    if (booking.userId?.toString() !== userId && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this booking'
      });
    }

    res.json({
      success: true,
      booking: {
        ...booking.toObject(),
        // Remove sensitive payment info
        payment: {
          ...booking.payment,
          cardNumber: undefined,
          cvv: undefined
        }
      }
    });

  } catch (error) {
    logger.error('Get booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve booking'
    });
  }
});

// Cancel booking
router.patch('/:bookingReference/cancel', [
  param('bookingReference').isString().notEmpty()
], authenticate, async (req, res) => {
  try {
    const { bookingReference } = req.params;
    const userId = req.user.id;

    const booking = await CompletedBooking.findByReference(bookingReference);
    
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check if user owns this booking
    if (booking.userId?.toString() !== userId) {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this booking'
      });
    }

    // Check if booking can be cancelled
    if (!booking.canCancel()) {
      return res.status(400).json({
        success: false,
        message: 'Booking cannot be cancelled. Must be at least 24 hours before departure.'
      });
    }

    // Update booking status
    booking.status = 'cancelled';
    booking.cancelledAt = new Date();
    await booking.save();

    logger.info(`Booking cancelled: ${bookingReference} by user ${userId}`);

    res.json({
      success: true,
      message: 'Booking cancelled successfully',
      booking: {
        bookingReference: booking.bookingReference,
        status: booking.status,
        cancelledAt: booking.cancelledAt
      }
    });

  } catch (error) {
    logger.error('Cancel booking error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cancel booking'
    });
  }
});

// Check in for flight
router.patch('/:bookingReference/checkin', [
  param('bookingReference').isString().notEmpty()
], authenticate, async (req, res) => {
  try {
    const { bookingReference } = req.params;
    const userId = req.user.id;

    const booking = await CompletedBooking.findByReference(bookingReference);
    
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check if user owns this booking
    if (booking.userId?.toString() !== userId) {
      return res.status(403).json({
        success: false,
        message: 'Access denied to this booking'
      });
    }

    // Check if can check in
    if (!booking.canCheckIn()) {
      return res.status(400).json({
        success: false,
        message: 'Check-in not available. Must be within 24 hours of departure.'
      });
    }

    // Update check-in status
    booking.checkedIn = true;
    booking.checkedInAt = new Date();
    await booking.save();

    logger.info(`Check-in completed: ${bookingReference} by user ${userId}`);

    res.json({
      success: true,
      message: 'Check-in completed successfully',
      booking: {
        bookingReference: booking.bookingReference,
        checkedIn: booking.checkedIn,
        checkedInAt: booking.checkedInAt
      }
    });

  } catch (error) {
    logger.error('Check-in error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete check-in'
    });
  }
});

module.exports = router;