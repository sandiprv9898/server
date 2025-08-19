const express = require('express');
const { body, query, validationResult } = require('express-validator');
const Flight = require('../models/Flight');
const { authenticate, optionalAuth } = require('../middleware/auth');
const redis = require('../config/redis');
const logger = require('../config/logger');

const router = express.Router();

// Validation rules
const searchValidation = [
  query('origin')
    .notEmpty()
    .withMessage('Origin airport code is required')
    .isLength({ min: 3, max: 3 })
    .withMessage('Origin airport code must be 3 characters')
    .isAlpha()
    .withMessage('Origin airport code must contain only letters'),
  
  query('destination')
    .notEmpty()
    .withMessage('Destination airport code is required')
    .isLength({ min: 3, max: 3 })
    .withMessage('Destination airport code must be 3 characters')
    .isAlpha()
    .withMessage('Destination airport code must contain only letters'),
  
  query('departureDate')
    .notEmpty()
    .withMessage('Departure date is required')
    .isISO8601()
    .withMessage('Departure date must be a valid date')
    .custom((value) => {
      const today = new Date();
      const departure = new Date(value);
      if (departure < today) {
        throw new Error('Departure date cannot be in the past');
      }
      return true;
    }),
  
  query('returnDate')
    .optional()
    .isISO8601()
    .withMessage('Return date must be a valid date')
    .custom((value, { req }) => {
      if (value) {
        const departure = new Date(req.query.departureDate);
        const returnDate = new Date(value);
        if (returnDate <= departure) {
          throw new Error('Return date must be after departure date');
        }
      }
      return true;
    }),
  
  query('passengers')
    .optional()
    .isInt({ min: 1, max: 9 })
    .withMessage('Passengers must be between 1 and 9'),
  
  query('cabinClass')
    .optional()
    .isIn(['economy', 'premium', 'business', 'first'])
    .withMessage('Invalid cabin class'),
  
  query('sortBy')
    .optional()
    .isIn(['price', 'duration', 'departure', 'arrival'])
    .withMessage('Invalid sort option'),
  
  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('Sort order must be asc or desc')
];

const flightStatusValidation = [
  query('flightNumber')
    .optional()
    .matches(/^[A-Z]{2}\d{1,4}$/)
    .withMessage('Invalid flight number format'),
  
  query('date')
    .optional()
    .isISO8601()
    .withMessage('Date must be a valid date')
];

// @route   GET /api/v1/flights/search
// @desc    Search flights
// @access  Public
router.get('/search', optionalAuth, searchValidation, async (req, res, next) => {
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
      origin,
      destination,
      departureDate,
      returnDate,
      passengers = 1,
      cabinClass = 'economy',
      sortBy = 'price',
      sortOrder = 'asc',
      maxPrice,
      maxDuration,
      stops,
      airlines,
      departureTimeRange,
      arrivalTimeRange,
      page = 1,
      limit = 20
    } = req.query;

    // Create cache key
    const cacheKey = `search:${JSON.stringify({
      origin: origin.toUpperCase(),
      destination: destination.toUpperCase(),
      departureDate,
      returnDate,
      passengers,
      cabinClass,
      sortBy,
      sortOrder,
      maxPrice,
      maxDuration,
      stops,
      airlines,
      departureTimeRange,
      arrivalTimeRange,
      page,
      limit
    })}`;

    // Check cache first
    const cachedResults = await redis.get(cacheKey);
    if (cachedResults) {
      logger.info(`Flight search cache hit for ${origin} -> ${destination}`);
      return res.json(JSON.parse(cachedResults));
    }

    // Build search query
    const searchQuery = {
      'route.origin.code': origin.toUpperCase(),
      'route.destination.code': destination.toUpperCase(),
      'schedule.departure.date': {
        $gte: new Date(departureDate),
        $lt: new Date(new Date(departureDate).getTime() + 24 * 60 * 60 * 1000)
      },
      isActive: true,
      [`availableSeats.${cabinClass}`]: { $gte: parseInt(passengers) }
    };

    // Add filters
    if (maxPrice) {
      searchQuery[`pricing.baseFare.${cabinClass}`] = { $lte: parseFloat(maxPrice) };
    }

    if (maxDuration) {
      const maxMinutes = parseInt(maxDuration);
      searchQuery.$expr = {
        $lte: [
          { $add: [{ $multiply: ['$route.duration.hours', 60] }, '$route.duration.minutes'] },
          maxMinutes
        ]
      };
    }

    if (stops) {
      searchQuery.stops = parseInt(stops);
    }

    if (airlines) {
      const airlineList = airlines.split(',').map(a => a.trim().toUpperCase());
      searchQuery['airline.code'] = { $in: airlineList };
    }

    if (departureTimeRange) {
      const [startTime, endTime] = departureTimeRange.split('-');
      searchQuery['schedule.departure.time'] = {
        $gte: startTime,
        $lte: endTime
      };
    }

    if (arrivalTimeRange) {
      const [startTime, endTime] = arrivalTimeRange.split('-');
      searchQuery['schedule.arrival.time'] = {
        $gte: startTime,
        $lte: endTime
      };
    }

    // Build sort object
    const sortObject = {};
    switch (sortBy) {
      case 'price':
        sortObject[`pricing.baseFare.${cabinClass}`] = sortOrder === 'desc' ? -1 : 1;
        break;
      case 'duration':
        sortObject['route.duration.hours'] = sortOrder === 'desc' ? -1 : 1;
        sortObject['route.duration.minutes'] = sortOrder === 'desc' ? -1 : 1;
        break;
      case 'departure':
        sortObject['schedule.departure.time'] = sortOrder === 'desc' ? -1 : 1;
        break;
      case 'arrival':
        sortObject['schedule.arrival.time'] = sortOrder === 'desc' ? -1 : 1;
        break;
      default:
        sortObject['schedule.departure.time'] = 1;
    }

    // Execute search with pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [outboundFlights, totalCount] = await Promise.all([
      Flight.find(searchQuery)
        .sort(sortObject)
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      Flight.countDocuments(searchQuery)
    ]);

    let returnFlights = [];
    
    // Search return flights if return date provided
    if (returnDate) {
      const returnQuery = {
        'route.origin.code': destination.toUpperCase(),
        'route.destination.code': origin.toUpperCase(),
        'schedule.departure.date': {
          $gte: new Date(returnDate),
          $lt: new Date(new Date(returnDate).getTime() + 24 * 60 * 60 * 1000)
        },
        isActive: true,
        [`availableSeats.${cabinClass}`]: { $gte: parseInt(passengers) }
      };

      // Apply same filters to return flights
      if (maxPrice) {
        returnQuery[`pricing.baseFare.${cabinClass}`] = { $lte: parseFloat(maxPrice) };
      }

      if (maxDuration) {
        const maxMinutes = parseInt(maxDuration);
        returnQuery.$expr = {
          $lte: [
            { $add: [{ $multiply: ['$route.duration.hours', 60] }, '$route.duration.minutes'] },
            maxMinutes
          ]
        };
      }

      returnFlights = await Flight.find(returnQuery)
        .sort(sortObject)
        .limit(parseInt(limit))
        .lean();
    }

    // Calculate pricing summary
    const pricingSummary = {
      minPrice: outboundFlights.length > 0 ? 
        Math.min(...outboundFlights.map(f => f.pricing.baseFare[cabinClass])) : 0,
      maxPrice: outboundFlights.length > 0 ? 
        Math.max(...outboundFlights.map(f => f.pricing.baseFare[cabinClass])) : 0,
      averagePrice: outboundFlights.length > 0 ? 
        outboundFlights.reduce((sum, f) => sum + f.pricing.baseFare[cabinClass], 0) / outboundFlights.length : 0
    };

    // Get unique airlines
    const availableAirlines = [...new Set(outboundFlights.map(f => ({
      code: f.airline.code,
      name: f.airline.name
    })))];

    const response = {
      success: true,
      data: {
        outbound: outboundFlights,
        return: returnFlights,
        searchCriteria: {
          origin: origin.toUpperCase(),
          destination: destination.toUpperCase(),
          departureDate,
          returnDate,
          passengers: parseInt(passengers),
          cabinClass,
          tripType: returnDate ? 'round-trip' : 'one-way'
        },
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(totalCount / parseInt(limit)),
          totalResults: totalCount,
          hasNextPage: parseInt(page) < Math.ceil(totalCount / parseInt(limit)),
          hasPreviousPage: parseInt(page) > 1
        },
        filters: {
          airlines: availableAirlines,
          pricingSummary,
          availableStops: [...new Set(outboundFlights.map(f => f.stops || 0))].sort(),
          departureTimeRanges: ['06:00-12:00', '12:00-18:00', '18:00-00:00', '00:00-06:00']
        }
      }
    };

    // Cache results for 5 minutes
    await redis.set(cacheKey, JSON.stringify(response), 300);

    // Log search
    logger.info(`Flight search: ${origin} -> ${destination}`, {
      userId: req.user?.id,
      origin,
      destination,
      departureDate,
      returnDate,
      passengers,
      cabinClass,
      resultsCount: outboundFlights.length,
      ip: req.ip
    });

    res.json(response);

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/flights/status
// @desc    Get flight status
// @access  Public
router.get('/status/check', flightStatusValidation, async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array()
      });
    }

    const { flightNumber, date, airline } = req.query;

    if (!flightNumber && !airline) {
      return res.status(400).json({
        success: false,
        message: 'Flight number or airline is required'
      });
    }

    // Build query
    const query = { isActive: true };

    if (flightNumber) {
      query.flightNumber = flightNumber.toUpperCase();
    }

    if (airline) {
      query['airline.code'] = airline.toUpperCase();
    }

    if (date) {
      query['schedule.departure.date'] = {
        $gte: new Date(date),
        $lt: new Date(new Date(date).getTime() + 24 * 60 * 60 * 1000)
      };
    } else {
      // Default to today
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      
      query['schedule.departure.date'] = {
        $gte: today,
        $lt: tomorrow
      };
    }

    const flights = await Flight.find(query)
      .sort({ 'schedule.departure.time': 1 })
      .limit(10);

    if (flights.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No flights found matching the criteria'
      });
    }

    // Add real-time status updates
    const flightsWithStatus = flights.map(flight => {
      const statusInfo = flight.getStatusWithDelay();
      return {
        ...flight.toObject(),
        currentStatus: statusInfo,
        estimatedDeparture: flight.schedule.departure.time,
        estimatedArrival: flight.schedule.arrival.time,
        lastUpdated: new Date()
      };
    });

    res.json({
      success: true,
      data: { flights: flightsWithStatus }
    });

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/flights/popular-routes
// @desc    Get popular flight routes
// @access  Public
router.get('/popular-routes', async (req, res, next) => {
  try {
    const { limit = 10 } = req.query;

    // Check cache first
    const cacheKey = `popular-routes:${limit}`;
    const cachedRoutes = await redis.get(cacheKey);
    
    if (cachedRoutes) {
      return res.json(JSON.parse(cachedRoutes));
    }

    // Aggregate popular routes based on flight frequency
    const popularRoutes = await Flight.aggregate([
      {
        $match: {
          isActive: true,
          'schedule.departure.date': {
            $gte: new Date(),
            $lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // Next 30 days
          }
        }
      },
      {
        $group: {
          _id: {
            origin: '$route.origin.code',
            destination: '$route.destination.code',
            originCity: '$route.origin.city',
            destinationCity: '$route.destination.city'
          },
          flightCount: { $sum: 1 },
          averagePrice: { $avg: '$pricing.baseFare.economy' },
          minPrice: { $min: '$pricing.baseFare.economy' },
          airlines: { $addToSet: '$airline.name' }
        }
      },
      {
        $sort: { flightCount: -1 }
      },
      {
        $limit: parseInt(limit)
      },
      {
        $project: {
          route: {
            origin: '$_id.origin',
            destination: '$_id.destination',
            originCity: '$_id.originCity',
            destinationCity: '$_id.destinationCity'
          },
          stats: {
            flightCount: '$flightCount',
            averagePrice: { $round: ['$averagePrice', 2] },
            minPrice: { $round: ['$minPrice', 2] },
            airlines: '$airlines'
          }
        }
      }
    ]);

    const response = {
      success: true,
      data: { routes: popularRoutes }
    };

    // Cache for 1 hour
    await redis.set(cacheKey, JSON.stringify(response), 3600);

    res.json(response);

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/flights/airports
// @desc    Search airports
// @access  Public
router.get('/airports', async (req, res, next) => {
  try {
    const { q, limit = 10 } = req.query;

    if (!q || q.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Search query must be at least 2 characters'
      });
    }

    const cacheKey = `airports:${q}:${limit}`;
    const cachedResults = await redis.get(cacheKey);
    
    if (cachedResults) {
      return res.json(JSON.parse(cachedResults));
    }

    // Get unique airports from flights
    const airports = await Flight.aggregate([
      {
        $match: { isActive: true }
      },
      {
        $group: {
          _id: null,
          origins: { $addToSet: '$route.origin' },
          destinations: { $addToSet: '$route.destination' }
        }
      },
      {
        $project: {
          airports: { $concatArrays: ['$origins', '$destinations'] }
        }
      },
      { $unwind: '$airports' },
      {
        $replaceRoot: { newRoot: '$airports' }
      },
      {
        $group: {
          _id: '$code',
          name: { $first: '$name' },
          city: { $first: '$city' },
          country: { $first: '$country' }
        }
      },
      {
        $match: {
          $or: [
            { _id: { $regex: q, $options: 'i' } },
            { name: { $regex: q, $options: 'i' } },
            { city: { $regex: q, $options: 'i' } },
            { country: { $regex: q, $options: 'i' } }
          ]
        }
      },
      {
        $project: {
          code: '$_id',
          name: 1,
          city: 1,
          country: 1,
          displayName: {
            $concat: ['$city', ' (', '$_id', ') - ', '$name']
          }
        }
      },
      { $sort: { city: 1 } },
      { $limit: parseInt(limit) }
    ]);

    const response = {
      success: true,
      data: { airports }
    };

    // Cache for 1 hour
    await redis.set(cacheKey, JSON.stringify(response), 3600);

    res.json(response);

  } catch (error) {
    next(error);
  }
});

// @route   GET /api/v1/flights/:id
// @desc    Get flight by ID
// @access  Public
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const flight = await Flight.findById(req.params.id);

    if (!flight) {
      return res.status(404).json({
        success: false,
        message: 'Flight not found'
      });
    }

    res.json({
      success: true,
      data: { flight }
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;