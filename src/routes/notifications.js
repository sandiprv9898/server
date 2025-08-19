const express = require('express');
const router = express.Router();
const { body, param, query, validationResult } = require('express-validator');
const { authenticate } = require('../middleware/auth');
const logger = require('../config/logger');

/**
 * Notifications API Routes
 * Handles REST endpoints for notification management
 */

// Validation middleware
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation error',
      errors: errors.array()
    });
  }
  next();
};

// Validation rules for notifications list
const notificationValidation = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be a positive integer'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('type').optional().isIn(['PRICE_DROP', 'PRICE_INCREASE', 'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'CHECK_IN_REMINDER', 'FLIGHT_DELAYED', 'GATE_CHANGE', 'PROMOTION', 'SYSTEM_UPDATE', 'LOYALTY_POINTS']).withMessage('Invalid notification type'),
  query('read').optional().isBoolean().withMessage('Read must be a boolean'),
  query('priority').optional().isIn(['high', 'medium', 'low']).withMessage('Invalid priority level')
];

/**
 * @route   GET /api/v1/notifications
 * @desc    Get user's notifications with pagination and filtering
 * @access  Private
 */
router.get('/', 
  authenticate,
  notificationValidation,
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const { page = 1, limit = 20, type, read, priority } = req.query;

      // Build filter criteria
      const filters = { userId };
      if (type) filters.type = type;
      if (read !== undefined) filters.read = read === 'true';
      if (priority) filters.priority = priority;

      // In a real implementation, this would query the database
      // For demo purposes, we'll return mock data
      const mockNotifications = [
        {
          id: 'notif_1640995200000_abc123',
          type: 'PRICE_DROP',
          title: 'Price Alert - NYC to London',
          message: 'Great news! The price for your saved search has dropped by $150. New price: $650',
          timestamp: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
          read: false,
          priority: 'high',
          actionable: true,
          actions: [
            { label: 'View Flights', action: 'view_flights', data: { route: 'JFK-LHR' } },
            { label: 'Book Now', action: 'book_now', data: { searchId: 'ss001' } }
          ],
          metadata: {
            searchId: 'ss001',
            oldPrice: 800,
            newPrice: 650,
            route: 'JFK-LHR',
            category: 'price_alert'
          }
        },
        {
          id: 'notif_1640991600000_def456',
          type: 'BOOKING_CONFIRMED',
          title: 'Booking Confirmed',
          message: 'Your flight booking AA1234 to New York has been confirmed.',
          timestamp: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
          read: false,
          priority: 'high',
          actionable: true,
          actions: [
            { label: 'View Booking', action: 'view_booking', data: { bookingId: 'BK001' } }
          ],
          metadata: {
            bookingId: 'BK001',
            flightNumber: 'AA1234',
            destination: 'New York',
            category: 'booking'
          }
        }
      ];

      // Apply filters (in real implementation, this would be done in the database query)
      let filteredNotifications = mockNotifications.filter(notification => {
        if (type && notification.type !== type) return false;
        if (read !== undefined && notification.read !== (read === 'true')) return false;
        if (priority && notification.priority !== priority) return false;
        return true;
      });

      // Calculate pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);
      const total = filteredNotifications.length;
      const notifications = filteredNotifications.slice(skip, skip + parseInt(limit));

      // Calculate counts by type and status
      const unreadCount = mockNotifications.filter(n => !n.read).length;
      const priorityCount = mockNotifications.filter(n => n.priority === 'high' && !n.read).length;
      const actionableCount = mockNotifications.filter(n => n.actionable && !n.read).length;

      res.json({
        success: true,
        data: {
          notifications,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total,
            pages: Math.ceil(total / parseInt(limit))
          },
          counts: {
            total: mockNotifications.length,
            unread: unreadCount,
            priority: priorityCount,
            actionable: actionableCount
          }
        }
      });

    } catch (error) {
      logger.error('Error fetching notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch notifications'
      });
    }
  }
);

/**
 * @route   POST /api/v1/notifications/:id/read
 * @desc    Mark a notification as read
 * @access  Private
 */
router.post('/:id/read',
  authenticate,
  [param('id').notEmpty().withMessage('Notification ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const notificationId = req.params.id;

      // In real implementation, update the notification in database
      // await Notification.updateOne(
      //   { _id: notificationId, userId },
      //   { read: true, readAt: new Date() }
      // );

      logger.info(`Notification ${notificationId} marked as read for user ${userId}`);

      res.json({
        success: true,
        message: 'Notification marked as read'
      });

    } catch (error) {
      logger.error('Error marking notification as read:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to mark notification as read'
      });
    }
  }
);

/**
 * @route   POST /api/v1/notifications/read-all
 * @desc    Mark all notifications as read for user
 * @access  Private
 */
router.post('/read-all',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;

      // In real implementation, update all notifications for user
      // await Notification.updateMany(
      //   { userId, read: false },
      //   { read: true, readAt: new Date() }
      // );

      logger.info(`All notifications marked as read for user ${userId}`);

      res.json({
        success: true,
        message: 'All notifications marked as read'
      });

    } catch (error) {
      logger.error('Error marking all notifications as read:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to mark all notifications as read'
      });
    }
  }
);

/**
 * @route   DELETE /api/v1/notifications/:id
 * @desc    Delete a specific notification
 * @access  Private
 */
router.delete('/:id',
  authenticate,
  [param('id').notEmpty().withMessage('Notification ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const notificationId = req.params.id;

      // In real implementation, delete from database
      // const result = await Notification.deleteOne({ _id: notificationId, userId });
      // if (result.deletedCount === 0) {
      //   return res.status(404).json({
      //     success: false,
      //     message: 'Notification not found'
      //   });
      // }

      logger.info(`Notification ${notificationId} deleted for user ${userId}`);

      res.json({
        success: true,
        message: 'Notification deleted successfully'
      });

    } catch (error) {
      logger.error('Error deleting notification:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to delete notification'
      });
    }
  }
);

/**
 * @route   DELETE /api/v1/notifications
 * @desc    Delete all notifications for user
 * @access  Private
 */
router.delete('/',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;

      // In real implementation, delete all notifications for user
      // await Notification.deleteMany({ userId });

      logger.info(`All notifications deleted for user ${userId}`);

      res.json({
        success: true,
        message: 'All notifications deleted successfully'
      });

    } catch (error) {
      logger.error('Error deleting all notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to delete all notifications'
      });
    }
  }
);

/**
 * @route   GET /api/v1/notifications/preferences
 * @desc    Get user notification preferences
 * @access  Private
 */
router.get('/preferences',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;

      // In real implementation, fetch from database or user profile
      const mockPreferences = {
        priceAlerts: true,
        bookingUpdates: true,
        promotions: false,
        systemUpdates: true,
        emailNotifications: true,
        pushNotifications: true,
        soundEnabled: false
      };

      res.json({
        success: true,
        data: mockPreferences
      });

    } catch (error) {
      logger.error('Error fetching notification preferences:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch notification preferences'
      });
    }
  }
);

// Validation rules for preferences
const preferencesValidation = [
  body('priceAlerts').optional().isBoolean(),
  body('bookingUpdates').optional().isBoolean(),
  body('promotions').optional().isBoolean(),
  body('systemUpdates').optional().isBoolean(),
  body('emailNotifications').optional().isBoolean(),
  body('pushNotifications').optional().isBoolean(),
  body('soundEnabled').optional().isBoolean()
];

/**
 * @route   PUT /api/v1/notifications/preferences
 * @desc    Update user notification preferences
 * @access  Private
 */
router.put('/preferences',
  authenticate,
  preferencesValidation,
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const preferences = req.body;

      // In real implementation, update user preferences in database
      // await User.updateOne({ _id: userId }, { 
      //   'notificationPreferences': preferences 
      // });

      logger.info(`Notification preferences updated for user ${userId}:`, preferences);

      res.json({
        success: true,
        message: 'Notification preferences updated successfully',
        data: preferences
      });

    } catch (error) {
      logger.error('Error updating notification preferences:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update notification preferences'
      });
    }
  }
);

/**
 * @route   POST /api/v1/notifications/test
 * @desc    Send a test notification (for testing purposes)
 * @access  Private
 */
router.post('/test',
  authenticate,
  [body('type').isIn(['PRICE_DROP', 'BOOKING_CONFIRMED', 'FLIGHT_DELAYED', 'PROMOTION']).withMessage('Invalid test notification type')],
  validateRequest,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const { type } = req.body;

      // Get notification service from app
      const notificationService = req.app.get('notificationService');
      
      if (!notificationService) {
        return res.status(500).json({
          success: false,
          message: 'Notification service not available'
        });
      }

      const testNotifications = {
        PRICE_DROP: {
          type: 'PRICE_DROP',
          title: 'Test Price Alert',
          message: 'This is a test notification for price alerts. The price for NYC to London has dropped!',
          actionable: true,
          actions: [{ label: 'View Deal', action: 'view_flights', data: {} }]
        },
        BOOKING_CONFIRMED: {
          type: 'BOOKING_CONFIRMED',
          title: 'Test Booking Confirmation',
          message: 'This is a test booking confirmation notification.',
          actionable: true,
          actions: [{ label: 'View Booking', action: 'view_booking', data: {} }]
        },
        FLIGHT_DELAYED: {
          type: 'FLIGHT_DELAYED',
          title: 'Test Flight Delay',
          message: 'This is a test flight delay notification.',
          actionable: true,
          actions: [{ label: 'View Status', action: 'view_flight_status', data: {} }]
        },
        PROMOTION: {
          type: 'PROMOTION',
          title: 'Test Promotion',
          message: 'This is a test promotional notification.',
          actionable: true,
          actions: [{ label: 'View Deals', action: 'view_deals', data: {} }]
        }
      };

      const testNotification = testNotifications[type];
      if (!testNotification) {
        return res.status(400).json({
          success: false,
          message: 'Invalid test notification type'
        });
      }

      const notification = await notificationService.sendToUser(userId, testNotification);

      res.json({
        success: true,
        message: 'Test notification sent successfully',
        data: notification
      });

    } catch (error) {
      logger.error('Error sending test notification:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to send test notification'
      });
    }
  }
);

/**
 * @route   GET /api/v1/notifications/offline
 * @desc    Get offline notifications for user (when reconnecting)
 * @access  Private
 */
router.get('/offline',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;

      // Get notification service from app
      const notificationService = req.app.get('notificationService');
      
      if (!notificationService) {
        return res.json({
          success: true,
          data: []
        });
      }

      const offlineNotifications = await notificationService.getOfflineNotifications(userId);

      res.json({
        success: true,
        data: offlineNotifications
      });

    } catch (error) {
      logger.error('Error fetching offline notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch offline notifications'
      });
    }
  }
);

module.exports = router;