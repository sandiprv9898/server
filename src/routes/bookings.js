const express = require('express');
const { body, validationResult } = require('express-validator');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Flight = require('../models/Flight');
const User = require('../models/User');
const { authenticate, authorizeOwnerOrAdmin, sensitiveRateLimit, logActivity } = require('../middleware/auth');
const logger = require('../config/logger');

const router = express.Router();

// Validation rules
const createBookingValidation = [
  body('flight')
    .notEmpty()
    .withMessage('Flight ID is required')
    .isMongoId()
    .withMessage('Invalid flight ID'),
  
  body('returnFlight')
    .optional()
    .isMongoId()
    .withMessage('Invalid return flight ID'),
  
  body('passengers')
    .isArray({ min: 1, max: 9 })
    .withMessage('Must have between 1 and 9 passengers'),
  
  body('passengers.*.firstName')
    .trim()
    .notEmpty()
    .withMessage('Passenger first name is required'),
  
  body('passengers.*.lastName')
    .trim()
    .notEmpty()
    .withMessage('Passenger last name is required'),
  
  body('passengers.*.dateOfBirth')
    .isISO8601()
    .withMessage('Valid date of birth is required'),
  
  body('passengers.*.passportNumber')
    .trim()
    .notEmpty()
    .withMessage('Passport number is required'),
  
  body('contactInfo.email')
    .isEmail()
    .withMessage('Valid email is required'),
  
  body('contactInfo.phone')
    .isMobilePhone()
    .withMessage('Valid phone number is required'),
  
  body('seats')
    .optional()
    .isArray()
    .withMessage('Seats must be an array'),
  
  body('extras')
    .optional()
    .isArray()
    .withMessage('Extras must be an array')
];

const updateBookingValidation = [
  body('passengers')
    .optional()
    .isArray({ min: 1, max: 9 })
    .withMessage('Must have between 1 and 9 passengers'),
  
  body('contactInfo.email')
    .optional()
    .isEmail()
    .withMessage('Valid email is required'),
  
  body('contactInfo.phone')
    .optional()
    .isMobilePhone()
    .withMessage('Valid phone number is required'),
  
  body('seats')
    .optional()
    .isArray()
    .withMessage('Seats must be an array'),
  
  body('extras')
    .optional()
    .isArray()
    .withMessage('Extras must be an array')
];

// @route   POST /api/v1/bookings
// @desc    Create new booking
// @access  Private
router.post('/', 
  authenticate, 
  sensitiveRateLimit(10), 
  createBookingValidation, 
  logActivity('create-booking'),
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

      const {
        flight: flightId,
        returnFlight: returnFlightId,
        passengers,
        seats = [],
        extras = [],
        contactInfo,
        promoCode,
        workspace = 'personal'
      } = req.body;

      // Verify flight exists and has availability
      const flight = await Flight.findById(flightId);
      if (!flight || !flight.isActive) {
        return res.status(404).json({
          success: false,
          message: 'Flight not found or not available'
        });
      }

      let returnFlight = null;
      if (returnFlightId) {
        returnFlight = await Flight.findById(returnFlightId);
        if (!returnFlight || !returnFlight.isActive) {
          return res.status(404).json({
            success: false,
            message: 'Return flight not found or not available'
          });
        }
      }

      // Check seat availability
      const cabinClass = seats.length > 0 ? seats[0].cabinClass : 'economy';
      const availableSeats = flight.availableSeats[cabinClass];
      
      if (availableSeats < passengers.length) {
        return res.status(400).json({
          success: false,
          message: `Not enough seats available. Only ${availableSeats} seats left in ${cabinClass} class.`
        });
      }

      // Calculate pricing
      const baseFare = flight.pricing.baseFare[cabinClass] * passengers.length;
      const taxes = flight.pricing.taxes * passengers.length;
      const fees = flight.pricing.fees * passengers.length;
      
      const seatFees = seats.reduce((total, seat) => total + (seat.price || 0), 0);
      const extrasFees = extras.reduce((total, extra) => total + (extra.price * (extra.quantity || 1)), 0);
      
      let discounts = 0;
      
      // Apply promo code discount if provided
      if (promoCode) {
        // Mock promo code logic - in real app, this would be in a database
        const promoCodes = {
          'SAVE10': { discount: 0.10, type: 'percentage' },
          'SAVE50': { discount: 50, type: 'fixed' },
          'WELCOME': { discount: 0.15, type: 'percentage' }
        };
        
        if (promoCodes[promoCode.toUpperCase()]) {
          const promo = promoCodes[promoCode.toUpperCase()];
          const subtotal = baseFare + taxes + fees + seatFees + extrasFees;
          
          if (promo.type === 'percentage') {
            discounts = Math.round(subtotal * promo.discount);
          } else {
            discounts = promo.discount;
          }
        }
      }

      const total = Math.max(0, baseFare + taxes + fees + seatFees + extrasFees - discounts);

      // Create booking
      const bookingData = {
        user: req.user._id,
        flights: {
          outbound: flightId,
          ...(returnFlightId && { return: returnFlightId })
        },
        tripType: returnFlightId ? 'round-trip' : 'one-way',
        passengers: passengers.map(p => ({
          ...p,
          passportExpiry: p.passportExpiry || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000) // Default 1 year
        })),
        seats: {
          outbound: seats,
          ...(returnFlightId && seats.return && { return: seats.return })
        },
        extras,
        contactInfo,
        pricing: {
          baseFare,
          taxes,
          fees,
          seatFees,
          extrasFees,
          discounts,
          total,
          currency: flight.pricing.currency || 'USD'
        },
        status: 'pending',
        workspace,
        ...(promoCode && {
          promoCode: {
            code: promoCode.toUpperCase(),
            discountAmount: discounts,
            discountType: promoCodes[promoCode.toUpperCase()]?.type || 'fixed'
          }
        })
      };

      const booking = new Booking(bookingData);
      await booking.save();

      // Update flight seat availability
      const seatUpdatePromises = [
        flight.updateSeatAvailability(cabinClass, passengers.length)
      ];

      if (returnFlight) {
        seatUpdatePromises.push(
          returnFlight.updateSeatAvailability(cabinClass, passengers.length)
        );
      }

      await Promise.all([
        ...seatUpdatePromises,
        flight.save(),
        ...(returnFlight ? [returnFlight.save()] : [])
      ]);

      // Add booking reference to flights
      flight.bookings.push(booking._id);
      if (returnFlight) {
        returnFlight.bookings.push(booking._id);
      }

      await Promise.all([
        flight.save(),
        ...(returnFlight ? [returnFlight.save()] : [])
      ]);

      // Populate booking for response
      await booking.populate([
        {
          path: 'flights.outbound flights.return',
          select: 'flightNumber airline route schedule status'
        },
        {
          path: 'user',
          select: 'firstName lastName email loyaltyProgram'
        }
      ]);

      // Log booking creation
      logger.info(`Booking created: ${booking.bookingReference}`, {
        userId: req.user._id,
        bookingId: booking._id,
        bookingReference: booking.bookingReference,
        flightId,
        returnFlightId,
        passengers: passengers.length,
        total,
        ip: req.ip
      });

      // Add loyalty miles (simplified calculation)
      const milesEarned = Math.floor(total * 0.05); // 5% of booking value
      if (milesEarned > 0) {
        await req.user.addMiles(milesEarned, `Flight booking ${booking.bookingReference}`);
        booking.loyaltyPoints.earned = milesEarned;
        await booking.save();
      }

      res.status(201).json({
        success: true,
        message: 'Booking created successfully',
        data: { booking }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   GET /api/v1/bookings
// @desc    Get user bookings
// @access  Private
router.get('/', authenticate, async (req, res, next) => {
  try {
    const {
      status,
      workspace,
      limit = 20,
      page = 1,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const options = {
      status,
      workspace,
      limit: parseInt(limit),
      skip: (parseInt(page) - 1) * parseInt(limit)
    };

    const bookings = await Booking.findByUser(req.user._id, options);

    // Get total count for pagination
    const totalCount = await Booking.countDocuments({
      user: req.user._id,
      ...(status && { status }),
      ...(workspace && { workspace })
    });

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

// @route   GET /api/v1/bookings/:id
// @desc    Get booking by ID
// @access  Private
router.get('/:id', authenticate, authorizeOwnerOrAdmin(), async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate([
        {
          path: 'flights.outbound flights.return',
          populate: {
            path: 'route',
            select: 'origin destination duration'
          }
        },
        {
          path: 'user',
          select: 'firstName lastName email loyaltyProgram'
        }
      ]);

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check ownership if not admin
    if (req.user.role !== 'admin' && booking.user._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    res.json({
      success: true,
      data: { booking }
    });

  } catch (error) {
    next(error);
  }
});

// @route   PUT /api/v1/bookings/:id
// @desc    Update booking
// @access  Private
router.put('/:id', 
  authenticate, 
  authorizeOwnerOrAdmin(), 
  updateBookingValidation, 
  logActivity('update-booking'),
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

      const booking = await Booking.findById(req.params.id);

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      // Check ownership if not admin
      if (req.user.role !== 'admin' && booking.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Access denied'
        });
      }

      // Check if booking can be modified
      if (!booking.canModify()) {
        return res.status(400).json({
          success: false,
          message: 'Booking cannot be modified at this time'
        });
      }

      const { passengers, contactInfo, seats, extras } = req.body;

      // Store old values for change tracking
      const oldValues = {
        passengers: booking.passengers,
        contactInfo: booking.contactInfo,
        seats: booking.seats,
        extras: booking.extras
      };

      // Update booking
      if (passengers) booking.passengers = passengers;
      if (contactInfo) booking.contactInfo = { ...booking.contactInfo, ...contactInfo };
      if (seats) booking.seats = { ...booking.seats, ...seats };
      if (extras) {
        booking.extras = extras;
        // Recalculate extras fees
        booking.pricing.extrasFees = extras.reduce((total, extra) => 
          total + (extra.price * (extra.quantity || 1)), 0
        );
      }

      // Add change record
      booking.changes.push({
        type: 'passenger-update',
        description: 'Booking details updated',
        fee: 0,
        processedBy: req.user._id,
        oldValue: oldValues,
        newValue: req.body
      });

      await booking.save();

      await booking.populate([
        {
          path: 'flights.outbound flights.return',
          select: 'flightNumber airline route schedule status'
        },
        {
          path: 'user',
          select: 'firstName lastName email'
        }
      ]);

      logger.info(`Booking updated: ${booking.bookingReference}`, {
        userId: req.user._id,
        bookingId: booking._id,
        bookingReference: booking.bookingReference,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Booking updated successfully',
        data: { booking }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   POST /api/v1/bookings/:id/cancel
// @desc    Cancel booking
// @access  Private
router.post('/:id/cancel', 
  authenticate, 
  authorizeOwnerOrAdmin(), 
  sensitiveRateLimit(3),
  logActivity('cancel-booking'),
  async (req, res, next) => {
    try {
      const { reason } = req.body;

      const booking = await Booking.findById(req.params.id)
        .populate('flights.outbound flights.return');

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      // Check ownership if not admin
      if (req.user.role !== 'admin' && booking.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Access denied'
        });
      }

      if (booking.status === 'cancelled') {
        return res.status(400).json({
          success: false,
          message: 'Booking is already cancelled'
        });
      }

      if (booking.status === 'completed') {
        return res.status(400).json({
          success: false,
          message: 'Cannot cancel a completed booking'
        });
      }

      // Calculate refund amount
      const refundAmount = booking.calculateRefund();

      // Update booking status
      booking.status = 'cancelled';
      
      // Process refund if applicable
      if (refundAmount > 0) {
        booking.payment.refunds.push({
          amount: refundAmount,
          reason: reason || 'Booking cancelled',
          processedDate: new Date()
        });
        
        booking.payment.status = refundAmount >= booking.pricing.total ? 'refunded' : 'partially-refunded';
      }

      // Add change record
      booking.changes.push({
        type: 'cancellation',
        description: reason || 'Booking cancelled',
        fee: booking.pricing.total - refundAmount,
        processedBy: req.user._id
      });

      await booking.save();

      // Restore seat availability
      const cabinClass = booking.seats.outbound[0]?.cabinClass || 'economy';
      const passengerCount = booking.passengers.length;

      const updatePromises = [];

      if (booking.flights.outbound) {
        booking.flights.outbound.availableSeats[cabinClass] += passengerCount;
        updatePromises.push(booking.flights.outbound.save());
      }

      if (booking.flights.return) {
        booking.flights.return.availableSeats[cabinClass] += passengerCount;
        updatePromises.push(booking.flights.return.save());
      }

      await Promise.all(updatePromises);

      logger.info(`Booking cancelled: ${booking.bookingReference}`, {
        userId: req.user._id,
        bookingId: booking._id,
        bookingReference: booking.bookingReference,
        refundAmount,
        reason,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Booking cancelled successfully',
        data: {
          booking,
          refundAmount,
          refundStatus: refundAmount > 0 ? 'processed' : 'no-refund-applicable'
        }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   POST /api/v1/bookings/:id/checkin
// @desc    Check in to flight
// @access  Private
router.post('/:id/checkin', 
  authenticate, 
  authorizeOwnerOrAdmin(),
  logActivity('checkin'),
  async (req, res, next) => {
    try {
      const { flightType = 'outbound' } = req.body;

      const booking = await Booking.findById(req.params.id)
        .populate('flights.outbound flights.return');

      if (!booking) {
        return res.status(404).json({
          success: false,
          message: 'Booking not found'
        });
      }

      // Check ownership if not admin
      if (req.user.role !== 'admin' && booking.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'Access denied'
        });
      }

      if (booking.status !== 'confirmed') {
        return res.status(400).json({
          success: false,
          message: 'Booking must be confirmed to check in'
        });
      }

      if (booking.checkIn[flightType].isCheckedIn) {
        return res.status(400).json({
          success: false,
          message: 'Already checked in for this flight'
        });
      }

      // Check if check-in is available (24 hours before departure)
      if (!booking.canCheckIn) {
        return res.status(400).json({
          success: false,
          message: 'Check-in not yet available or flight has departed'
        });
      }

      // Generate boarding passes
      const boardingPasses = booking.passengers.map((passenger, index) => {
        const boardingPassData = booking.generateBoardingPassData(index, flightType);
        return {
          passengerRef: passenger._id,
          barcodeData: boardingPassData.barcodeData,
          qrCodeData: boardingPassData.qrCodeData,
          gate: `A${Math.floor(Math.random() * 30) + 1}`, // Random gate assignment
          boardingTime: '45 minutes before departure',
          seat: booking.seats[flightType][index]?.seatNumber
        };
      });

      // Update check-in status
      booking.checkIn[flightType] = {
        isCheckedIn: true,
        checkInDate: new Date(),
        boardingPasses
      };

      // Update booking status if this was the main flight
      if (flightType === 'outbound' || !booking.flights.return) {
        booking.status = 'checked-in';
      }

      await booking.save();

      logger.info(`Check-in completed: ${booking.bookingReference}`, {
        userId: req.user._id,
        bookingId: booking._id,
        bookingReference: booking.bookingReference,
        flightType,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Check-in completed successfully',
        data: {
          booking,
          boardingPasses
        }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   GET /api/v1/bookings/:id/boarding-pass
// @desc    Get boarding pass
// @access  Private
router.get('/:id/boarding-pass', authenticate, authorizeOwnerOrAdmin(), async (req, res, next) => {
  try {
    const { flightType = 'outbound' } = req.query;

    const booking = await Booking.findById(req.params.id)
      .populate('flights.outbound flights.return');

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: 'Booking not found'
      });
    }

    // Check ownership if not admin
    if (req.user.role !== 'admin' && booking.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    if (!booking.checkIn[flightType].isCheckedIn) {
      return res.status(400).json({
        success: false,
        message: 'Must check in first to get boarding pass'
      });
    }

    const boardingPasses = booking.checkIn[flightType].boardingPasses;

    res.json({
      success: true,
      data: {
        boardingPasses,
        flight: booking.flights[flightType],
        booking: {
          reference: booking.bookingReference,
          passengers: booking.passengers
        }
      }
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;