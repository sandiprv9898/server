const express = require('express');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const Booking = require('../models/Booking');
const { authenticate, authorize, sensitiveRateLimit, logActivity } = require('../middleware/auth');
const logger = require('../config/logger');

const router = express.Router();

// Validation rules
const updateProfileValidation = [
  body('firstName')
    .optional()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('First name must be between 2 and 50 characters'),
  
  body('lastName')
    .optional()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Last name must be between 2 and 50 characters'),
  
  body('phone')
    .optional()
    .isMobilePhone()
    .withMessage('Please provide a valid phone number'),
  
  body('dateOfBirth')
    .optional()
    .isISO8601()
    .withMessage('Please provide a valid date of birth'),
  
  body('nationality')
    .optional()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Nationality must be between 2 and 50 characters'),
  
  body('passportNumber')
    .optional()
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Passport number must be between 3 and 20 characters'),
  
  body('passportExpiry')
    .optional()
    .isISO8601()
    .withMessage('Please provide a valid passport expiry date')
    .custom((value) => {
      if (new Date(value) <= new Date()) {
        throw new Error('Passport expiry date must be in the future');
      }
      return true;
    })
];

const preferencesValidation = [
  body('seatPreference')
    .optional()
    .isIn(['window', 'aisle', 'middle', 'any'])
    .withMessage('Invalid seat preference'),
  
  body('mealPreference')
    .optional()
    .isIn(['regular', 'vegetarian', 'vegan', 'kosher', 'halal', 'diabetic', 'child'])
    .withMessage('Invalid meal preference'),
  
  body('specialRequests')
    .optional()
    .isArray()
    .withMessage('Special requests must be an array'),
  
  body('notifications.email')
    .optional()
    .isBoolean()
    .withMessage('Email notifications must be true or false'),
  
  body('notifications.sms')
    .optional()
    .isBoolean()
    .withMessage('SMS notifications must be true or false'),
  
  body('notifications.push')
    .optional()
    .isBoolean()
    .withMessage('Push notifications must be true or false')
];

const workspaceValidation = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Workspace name is required')
    .isLength({ min: 2, max: 50 })
    .withMessage('Workspace name must be between 2 and 50 characters'),
  
  body('type')
    .optional()
    .isIn(['personal', 'business', 'family'])
    .withMessage('Invalid workspace type')
];

// @route   GET /api/v1/users/profile
// @desc    Get user profile
// @access  Private
router.get('/profile', authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-password -resetPasswordToken -resetPasswordExpire -emailVerificationToken');

    // Get booking statistics
    const bookingStats = await Booking.aggregate([
      { $match: { user: req.user._id } },
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          totalSpent: { $sum: '$pricing.total' },
          confirmedBookings: {
            $sum: { $cond: [{ $eq: ['$status', 'confirmed'] }, 1, 0] }
          },
          completedBookings: {
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
          }
        }
      }
    ]);

    const stats = bookingStats[0] || {
      totalBookings: 0,
      totalSpent: 0,
      confirmedBookings: 0,
      completedBookings: 0
    };

    res.json({
      success: true,
      data: {
        user,
        stats
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   PUT /api/v1/users/profile
// @desc    Update user profile
// @access  Private
router.put('/profile', 
  authenticate, 
  updateProfileValidation, 
  logActivity('update-profile'),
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

      const allowedUpdates = [
        'firstName', 'lastName', 'phone', 'dateOfBirth', 
        'nationality', 'passportNumber', 'passportExpiry'
      ];

      const updates = {};
      allowedUpdates.forEach(field => {
        if (req.body[field] !== undefined) {
          updates[field] = req.body[field];
        }
      });

      const user = await User.findByIdAndUpdate(
        req.user._id,
        updates,
        { new: true, runValidators: true }
      ).select('-password -resetPasswordToken -resetPasswordExpire -emailVerificationToken');

      logger.info(`Profile updated for user: ${user.email}`, {
        userId: user._id,
        email: user.email,
        updatedFields: Object.keys(updates),
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Profile updated successfully',
        data: { user }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   PUT /api/v1/users/preferences
// @desc    Update user preferences
// @access  Private
router.put('/preferences', 
  authenticate, 
  preferencesValidation, 
  logActivity('update-preferences'),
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

      const { seatPreference, mealPreference, specialRequests, notifications } = req.body;

      const updates = {};
      if (seatPreference !== undefined) updates['preferences.seatPreference'] = seatPreference;
      if (mealPreference !== undefined) updates['preferences.mealPreference'] = mealPreference;
      if (specialRequests !== undefined) updates['preferences.specialRequests'] = specialRequests;
      if (notifications !== undefined) updates['preferences.notifications'] = notifications;

      const user = await User.findByIdAndUpdate(
        req.user._id,
        updates,
        { new: true, runValidators: true }
      ).select('-password -resetPasswordToken -resetPasswordExpire -emailVerificationToken');

      logger.info(`Preferences updated for user: ${user.email}`, {
        userId: user._id,
        email: user.email,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Preferences updated successfully',
        data: { user }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   GET /api/v1/users/loyalty
// @desc    Get loyalty program details
// @access  Private
router.get('/loyalty', authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);

    // Get recent loyalty activity from bookings
    const recentBookings = await Booking.find({
      user: req.user._id,
      'loyaltyPoints.earned': { $gt: 0 }
    })
    .sort({ createdAt: -1 })
    .limit(10)
    .select('bookingReference loyaltyPoints createdAt flights')
    .populate('flights.outbound', 'flightNumber route.origin.code route.destination.code');

    // Calculate tier benefits
    const tierBenefits = {
      silver: {
        earnRate: 1,
        upgradeVouchers: 0,
        priorityBoarding: false,
        loungeAccess: false
      },
      gold: {
        earnRate: 1.5,
        upgradeVouchers: 2,
        priorityBoarding: true,
        loungeAccess: false
      },
      platinum: {
        earnRate: 2,
        upgradeVouchers: 4,
        priorityBoarding: true,
        loungeAccess: true
      },
      diamond: {
        earnRate: 2.5,
        upgradeVouchers: 6,
        priorityBoarding: true,
        loungeAccess: true
      }
    };

    // Calculate miles needed for next tier
    const milesNeeded = {
      silver: 25000,
      gold: 50000,
      platinum: 100000,
      diamond: null
    };

    const currentTier = user.loyaltyProgram.tier;
    const nextTierMiles = milesNeeded[currentTier];
    const milesUntilNextTier = nextTierMiles ? Math.max(0, nextTierMiles - user.loyaltyProgram.miles) : 0;

    res.json({
      success: true,
      data: {
        loyaltyProgram: user.loyaltyProgram,
        currentBenefits: tierBenefits[currentTier],
        milesUntilNextTier,
        recentActivity: recentBookings.map(booking => ({
          id: booking._id,
          bookingReference: booking.bookingReference,
          milesEarned: booking.loyaltyPoints.earned,
          date: booking.createdAt,
          flight: booking.flights.outbound
        }))
      }
    });

  } catch (error) {
    next(error);
  }
});

// @route   POST /api/v1/users/workspaces
// @desc    Create new workspace
// @access  Private
router.post('/workspaces', 
  authenticate, 
  workspaceValidation, 
  logActivity('create-workspace'),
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

      const { name, type = 'personal' } = req.body;

      const user = await User.findById(req.user._id);

      // Check if workspace name already exists
      const existingWorkspace = user.workspaces.find(ws => ws.name.toLowerCase() === name.toLowerCase());
      if (existingWorkspace) {
        return res.status(400).json({
          success: false,
          message: 'Workspace with this name already exists'
        });
      }

      // Add new workspace
      user.workspaces.push({
        name,
        type,
        isDefault: user.workspaces.length === 0
      });

      await user.save();

      logger.info(`Workspace created: ${name} for user: ${user.email}`, {
        userId: user._id,
        workspaceName: name,
        workspaceType: type,
        ip: req.ip
      });

      res.status(201).json({
        success: true,
        message: 'Workspace created successfully',
        data: { workspaces: user.workspaces }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   PUT /api/v1/users/workspaces/:workspaceId
// @desc    Update workspace
// @access  Private
router.put('/workspaces/:workspaceId', 
  authenticate, 
  workspaceValidation, 
  logActivity('update-workspace'),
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

      const { name, type } = req.body;
      const { workspaceId } = req.params;

      const user = await User.findById(req.user._id);
      const workspace = user.workspaces.id(workspaceId);

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: 'Workspace not found'
        });
      }

      // Check if new name conflicts with existing workspace
      if (name && name !== workspace.name) {
        const existingWorkspace = user.workspaces.find(
          ws => ws._id.toString() !== workspaceId && ws.name.toLowerCase() === name.toLowerCase()
        );
        if (existingWorkspace) {
          return res.status(400).json({
            success: false,
            message: 'Workspace with this name already exists'
          });
        }
      }

      // Update workspace
      if (name) workspace.name = name;
      if (type) workspace.type = type;

      await user.save();

      logger.info(`Workspace updated: ${workspace.name} for user: ${user.email}`, {
        userId: user._id,
        workspaceId,
        workspaceName: workspace.name,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Workspace updated successfully',
        data: { workspaces: user.workspaces }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   DELETE /api/v1/users/workspaces/:workspaceId
// @desc    Delete workspace
// @access  Private
router.delete('/workspaces/:workspaceId', 
  authenticate, 
  sensitiveRateLimit(5),
  logActivity('delete-workspace'),
  async (req, res, next) => {
    try {
      const { workspaceId } = req.params;

      const user = await User.findById(req.user._id);
      const workspace = user.workspaces.id(workspaceId);

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: 'Workspace not found'
        });
      }

      // Don't allow deletion of default workspace if it's the only one
      if (workspace.isDefault && user.workspaces.length === 1) {
        return res.status(400).json({
          success: false,
          message: 'Cannot delete the only workspace'
        });
      }

      // Check if there are bookings in this workspace
      const bookingsCount = await Booking.countDocuments({
        user: req.user._id,
        workspace: workspace.name
      });

      if (bookingsCount > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot delete workspace with ${bookingsCount} existing bookings. Please move or cancel them first.`
        });
      }

      // If deleting default workspace, make another one default
      if (workspace.isDefault && user.workspaces.length > 1) {
        const otherWorkspace = user.workspaces.find(ws => ws._id.toString() !== workspaceId);
        otherWorkspace.isDefault = true;
      }

      // Remove workspace
      workspace.deleteOne();
      await user.save();

      logger.info(`Workspace deleted: ${workspace.name} for user: ${user.email}`, {
        userId: user._id,
        workspaceId,
        workspaceName: workspace.name,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Workspace deleted successfully',
        data: { workspaces: user.workspaces }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   POST /api/v1/users/workspaces/:workspaceId/set-default
// @desc    Set default workspace
// @access  Private
router.post('/workspaces/:workspaceId/set-default', 
  authenticate, 
  logActivity('set-default-workspace'),
  async (req, res, next) => {
    try {
      const { workspaceId } = req.params;

      const user = await User.findById(req.user._id);
      const workspace = user.workspaces.id(workspaceId);

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: 'Workspace not found'
        });
      }

      // Remove default from all workspaces
      user.workspaces.forEach(ws => {
        ws.isDefault = false;
      });

      // Set new default
      workspace.isDefault = true;
      await user.save();

      logger.info(`Default workspace set: ${workspace.name} for user: ${user.email}`, {
        userId: user._id,
        workspaceId,
        workspaceName: workspace.name,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Default workspace updated successfully',
        data: { workspaces: user.workspaces }
      });

    } catch (error) {
      next(error);
    }
  }
);

// @route   DELETE /api/v1/users/account
// @desc    Delete user account
// @access  Private
router.delete('/account', 
  authenticate, 
  sensitiveRateLimit(2),
  logActivity('delete-account'),
  async (req, res, next) => {
    try {
      const { password } = req.body;

      if (!password) {
        return res.status(400).json({
          success: false,
          message: 'Password confirmation is required'
        });
      }

      // Get user with password
      const user = await User.findById(req.user._id).select('+password');

      // Verify password
      const isPasswordValid = await user.comparePassword(password);
      if (!isPasswordValid) {
        return res.status(401).json({
          success: false,
          message: 'Invalid password'
        });
      }

      // Check for active bookings
      const activeBookings = await Booking.countDocuments({
        user: req.user._id,
        status: { $in: ['confirmed', 'checked-in'] }
      });

      if (activeBookings > 0) {
        return res.status(400).json({
          success: false,
          message: `Cannot delete account with ${activeBookings} active bookings. Please complete or cancel them first.`
        });
      }

      // Anonymize booking data instead of deleting
      await Booking.updateMany(
        { user: req.user._id },
        {
          $set: {
            'contactInfo.email': 'deleted-user@example.com',
            'contactInfo.phone': 'DELETED',
            'passengers': []
          }
        }
      );

      // Delete user account
      await User.findByIdAndDelete(req.user._id);

      logger.info(`User account deleted: ${user.email}`, {
        userId: user._id,
        email: user.email,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Account deleted successfully'
      });

    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;