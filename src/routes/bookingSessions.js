const express = require('express');
const router = express.Router();
const BookingSession = require('../models/BookingSession');
const { authenticate } = require('../middleware/auth');
const { body, param, validationResult } = require('express-validator');
const { v4: uuidv4 } = require('uuid');

// Middleware for session ID generation
const generateSessionId = (req, res, next) => {
  if (!req.body.sessionId) {
    req.body.sessionId = uuidv4();
  }
  next();
};

// Middleware for input validation
const validateBookingSession = [
  body('currentStep').isInt({ min: 1, max: 6 }).optional(),
  body('selectedFlight').isObject().optional(),
  body('selectedSeats').isArray().optional(),
  body('passengers').isArray().optional(),
  body('contactInfo').isObject().optional(),
  body('paymentInfo').isObject().optional(),
  body('bookingExtras').isObject().optional(),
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

// Create or update booking session
router.post('/', generateSessionId, validateBookingSession, async (req, res) => {
  try {
    const { sessionId } = req.body;
    const userId = req.user?.id || null;
    
    // Check if session already exists
    let session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (session) {
      // Update existing session
      Object.assign(session, {
        ...req.body,
        userId,
        lastActivity: new Date(),
        metadata: {
          userAgent: req.get('User-Agent'),
          ipAddress: req.ip,
          language: req.get('Accept-Language')
        }
      });
      
      // Extend session if needed
      session.extendSession();
      
      await session.save();
    } else {
      // Create new session
      session = new BookingSession({
        ...req.body,
        sessionId,
        userId,
        metadata: {
          userAgent: req.get('User-Agent'),
          ipAddress: req.ip,
          language: req.get('Accept-Language')
        }
      });
      
      await session.save();
    }

    res.json({
      success: true,
      session: {
        sessionId: session.sessionId,
        currentStep: session.currentStep,
        expiresAt: session.expiresAt,
        lastActivity: session.lastActivity
      }
    });

  } catch (error) {
    console.error('Create/Update booking session error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save booking session',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Get booking session
router.get('/:sessionId', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    // Remove expired seats
    if (session.hasExpiredSeats()) {
      session.removeExpiredSeats();
      await session.save();
    }
    
    // Update last activity
    session.lastActivity = new Date();
    await session.save();
    
    res.json({
      success: true,
      session: session.toObject()
    });

  } catch (error) {
    console.error('Get booking session error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve booking session'
    });
  }
});

// Update booking step
router.patch('/:sessionId/step', [
  param('sessionId').isUUID(),
  body('currentStep').isInt({ min: 1, max: 6 })
], validateBookingSession, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { currentStep } = req.body;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    session.currentStep = currentStep;
    session.lastActivity = new Date();
    session.extendSession();
    
    await session.save();
    
    res.json({
      success: true,
      currentStep: session.currentStep,
      expiresAt: session.expiresAt
    });

  } catch (error) {
    console.error('Update booking step error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update booking step'
    });
  }
});

// Reserve seats
router.post('/:sessionId/seats', [
  param('sessionId').isUUID(),
  body('seats').isArray({ min: 1 })
], validateBookingSession, async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { seats } = req.body;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    // Check seat availability (simulate real seat checking)
    const unavailableSeats = [];
    const availableSeats = [];
    
    for (const seatRequest of seats) {
      // Simulate seat availability check
      const isAvailable = Math.random() > 0.1; // 90% availability rate
      
      if (isAvailable) {
        availableSeats.push({
          ...seatRequest,
          reservedAt: new Date(),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000) // 15 minutes
        });
      } else {
        unavailableSeats.push(seatRequest.seatNumber);
      }
    }
    
    if (unavailableSeats.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Some seats are no longer available',
        unavailableSeats
      });
    }
    
    // Reserve seats
    session.selectedSeats = availableSeats;
    session.lastActivity = new Date();
    
    await session.save();
    
    res.json({
      success: true,
      reservedSeats: session.selectedSeats,
      expiresAt: session.selectedSeats[0]?.expiresAt
    });

  } catch (error) {
    console.error('Reserve seats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reserve seats'
    });
  }
});

// Extend seat reservation
router.patch('/:sessionId/seats/extend', [
  param('sessionId').isUUID()
], async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    if (session.selectedSeats.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No seats to extend'
      });
    }
    
    session.extendSeatReservation(15); // Extend by 15 minutes
    session.lastActivity = new Date();
    
    await session.save();
    
    res.json({
      success: true,
      message: 'Seat reservation extended',
      expiresAt: session.selectedSeats[0]?.expiresAt
    });

  } catch (error) {
    console.error('Extend seat reservation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to extend seat reservation'
    });
  }
});

// Validate flight pricing
router.post('/:sessionId/validate-pricing', [
  param('sessionId').isUUID()
], async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    // Simulate price validation and updates
    const priceChanges = [];
    let updatedPricing = { ...session.pricing };
    
    // Simulate flight price change (5% chance of price change)
    if (Math.random() < 0.05) {
      const oldPrice = session.selectedFlight?.price || 0;
      const priceChange = Math.round(oldPrice * (Math.random() * 0.1 - 0.05)); // ±5% change
      const newPrice = oldPrice + priceChange;
      
      if (session.selectedFlight) {
        session.selectedFlight.price = newPrice;
        updatedPricing.baseFare = newPrice * (session.passengers?.length || 1);
      }
      
      priceChanges.push({
        type: 'flight',
        description: 'Flight price updated',
        oldPrice,
        newPrice,
        change: priceChange
      });
    }
    
    // Recalculate totals
    updatedPricing.total = (updatedPricing.baseFare || 0) + 
                          (updatedPricing.seats || 0) + 
                          (updatedPricing.extras || 0) + 
                          (updatedPricing.taxes || 0) - 
                          (updatedPricing.discount || 0);
    updatedPricing.lastUpdated = new Date();
    
    session.pricing = updatedPricing;
    session.lastActivity = new Date();
    
    await session.save();
    
    res.json({
      success: true,
      priceChanges,
      pricing: updatedPricing,
      hasChanges: priceChanges.length > 0
    });

  } catch (error) {
    console.error('Validate pricing error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate pricing'
    });
  }
});

// Complete booking session
router.post('/:sessionId/complete', [
  param('sessionId').isUUID()
], async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    // Mark session as completed
    session.status = 'completed';
    session.lastActivity = new Date();
    
    await session.save();
    
    res.json({
      success: true,
      message: 'Booking session completed',
      bookingReference: `FB${Date.now().toString().slice(-6)}`
    });

  } catch (error) {
    console.error('Complete booking session error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete booking session'
    });
  }
});

// Cancel booking session
router.delete('/:sessionId', [
  param('sessionId').isUUID()
], async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user?.id || null;
    
    const session = await BookingSession.findActiveSession(sessionId, userId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Booking session not found or expired'
      });
    }
    
    session.status = 'cancelled';
    session.selectedSeats = []; // Release seats
    
    await session.save();
    
    res.json({
      success: true,
      message: 'Booking session cancelled'
    });

  } catch (error) {
    console.error('Cancel booking session error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cancel booking session'
    });
  }
});

// Cleanup expired sessions (internal endpoint)
router.post('/cleanup/expired', async (req, res) => {
  try {
    const result = await BookingSession.cleanupExpired();
    
    res.json({
      success: true,
      message: 'Cleanup completed',
      modifiedCount: result.modifiedCount
    });

  } catch (error) {
    console.error('Cleanup expired sessions error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to cleanup expired sessions'
    });
  }
});

module.exports = router;