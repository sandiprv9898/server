const logger = require('../config/logger');
const cron = require('node-cron');

/**
 * Real-time Notification Service for Backend
 * Handles WebSocket notifications, price alerts, booking updates, and scheduled notifications
 */
class NotificationService {
  constructor(io, redis = null) {
    this.io = io;
    this.redis = redis;
    this.scheduledJobs = new Map();
    this.priceAlertJobs = new Map();
    this.isInitialized = false;
  }

  /**
   * Initialize the notification service
   */
  async initialize() {
    if (this.isInitialized) return;

    logger.info('Initializing Notification Service...');
    
    // Set up scheduled tasks
    this.setupScheduledTasks();
    
    // Initialize price monitoring
    this.initializePriceMonitoring();
    
    this.isInitialized = true;
    logger.info('Notification Service initialized successfully');
  }

  /**
   * Send notification to specific user
   */
  async sendToUser(userId, notification) {
    try {
      const notificationData = {
        id: this.generateNotificationId(),
        timestamp: new Date().toISOString(),
        ...notification
      };

      // Send via Socket.IO to user's room
      this.io.to(`user:${userId}`).emit('notification', notificationData);
      
      // Store in Redis for offline users (if Redis is available)
      if (this.redis) {
        await this.storeOfflineNotification(userId, notificationData);
      }
      
      logger.info(`Notification sent to user ${userId}:`, notificationData.type);
      return notificationData;
      
    } catch (error) {
      logger.error('Error sending notification to user:', error);
      throw error;
    }
  }

  /**
   * Send notification to all users tracking a flight
   */
  async sendToFlightTrackers(flightId, notification) {
    try {
      const notificationData = {
        id: this.generateNotificationId(),
        timestamp: new Date().toISOString(),
        ...notification
      };

      this.io.to(`flight:${flightId}`).emit('flight_status', notificationData);
      
      logger.info(`Flight notification sent to trackers of flight ${flightId}:`, notificationData.type);
      return notificationData;
      
    } catch (error) {
      logger.error('Error sending flight notification:', error);
      throw error;
    }
  }

  /**
   * Send notification to all users tracking a booking
   */
  async sendToBookingTrackers(bookingId, notification) {
    try {
      const notificationData = {
        id: this.generateNotificationId(),
        timestamp: new Date().toISOString(),
        ...notification
      };

      this.io.to(`booking:${bookingId}`).emit('booking_update', notificationData);
      
      logger.info(`Booking notification sent to trackers of booking ${bookingId}:`, notificationData.type);
      return notificationData;
      
    } catch (error) {
      logger.error('Error sending booking notification:', error);
      throw error;
    }
  }

  /**
   * Send price alert notification
   */
  async sendPriceAlert(userId, alert) {
    const notification = {
      type: alert.priceChange < 0 ? 'PRICE_DROP' : 'PRICE_INCREASE',
      title: `Price Alert - ${alert.route}`,
      message: alert.priceChange < 0 
        ? `Great news! Price dropped by $${Math.abs(alert.priceChange)} to $${alert.newPrice}`
        : `Price increased by $${alert.priceChange} to $${alert.newPrice}`,
      actionable: true,
      actions: [
        { label: 'View Flights', action: 'view_flights', data: alert.searchParams }
      ],
      metadata: {
        ...alert,
        category: 'price_alert'
      }
    };

    return this.sendToUser(userId, notification);
  }

  /**
   * Send booking confirmation notification
   */
  async sendBookingConfirmation(userId, booking) {
    const notification = {
      type: 'BOOKING_CONFIRMED',
      title: 'Booking Confirmed',
      message: `Your flight booking ${booking.bookingReference} has been confirmed. Check-in opens 24 hours before departure.`,
      actionable: true,
      actions: [
        { label: 'View Booking', action: 'view_booking', data: { bookingId: booking.id } },
        { label: 'Add to Calendar', action: 'add_calendar', data: { bookingId: booking.id } }
      ],
      metadata: {
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        flightNumber: booking.flightNumber,
        destination: booking.destination,
        category: 'booking'
      }
    };

    // Schedule check-in reminder for 24 hours before departure
    this.scheduleCheckInReminder(userId, booking);

    return this.sendToUser(userId, notification);
  }

  /**
   * Send booking cancellation notification
   */
  async sendBookingCancellation(userId, booking) {
    const notification = {
      type: 'BOOKING_CANCELLED',
      title: 'Booking Cancelled',
      message: `Your booking ${booking.bookingReference} has been cancelled. Refund will be processed within 3-5 business days.`,
      actionable: true,
      actions: [
        { label: 'View Booking', action: 'view_booking', data: { bookingId: booking.id } }
      ],
      metadata: {
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        category: 'booking'
      }
    };

    // Cancel any scheduled reminders for this booking
    this.cancelScheduledNotifications(booking.id);

    return this.sendToUser(userId, notification);
  }

  /**
   * Send flight delay notification
   */
  async sendFlightDelay(flightId, delayInfo) {
    const notification = {
      type: 'FLIGHT_DELAYED',
      title: 'Flight Delay Notice',
      message: `Flight ${delayInfo.flightNumber} is delayed by ${delayInfo.delayMinutes} minutes. New departure time: ${delayInfo.newDepartureTime}`,
      actionable: true,
      actions: [
        { label: 'View Flight Status', action: 'view_flight_status', data: { flightId } }
      ],
      metadata: {
        flightId,
        flightNumber: delayInfo.flightNumber,
        delayMinutes: delayInfo.delayMinutes,
        newDepartureTime: delayInfo.newDepartureTime,
        category: 'flight_status'
      }
    };

    return this.sendToFlightTrackers(flightId, notification);
  }

  /**
   * Send gate change notification
   */
  async sendGateChange(flightId, gateInfo) {
    const notification = {
      type: 'GATE_CHANGE',
      title: 'Gate Change Notice',
      message: `Flight ${gateInfo.flightNumber} gate changed from ${gateInfo.oldGate} to ${gateInfo.newGate}`,
      actionable: true,
      actions: [
        { label: 'View Flight Status', action: 'view_flight_status', data: { flightId } }
      ],
      metadata: {
        flightId,
        flightNumber: gateInfo.flightNumber,
        oldGate: gateInfo.oldGate,
        newGate: gateInfo.newGate,
        category: 'flight_status'
      }
    };

    return this.sendToFlightTrackers(flightId, notification);
  }

  /**
   * Send loyalty points notification
   */
  async sendLoyaltyPoints(userId, pointsInfo) {
    const notification = {
      type: 'LOYALTY_POINTS',
      title: 'Points Earned',
      message: `You earned ${pointsInfo.pointsEarned} loyalty points! ${pointsInfo.message || ''}`,
      actionable: true,
      actions: [
        { label: 'View Points', action: 'view_loyalty', data: {} }
      ],
      metadata: {
        pointsEarned: pointsInfo.pointsEarned,
        totalPoints: pointsInfo.totalPoints,
        tier: pointsInfo.tier,
        category: 'loyalty'
      }
    };

    return this.sendToUser(userId, notification);
  }

  /**
   * Schedule check-in reminder
   */
  scheduleCheckInReminder(userId, booking) {
    const departureTime = new Date(booking.departureTime);
    const reminderTime = new Date(departureTime.getTime() - (24 * 60 * 60 * 1000)); // 24 hours before

    if (reminderTime > new Date()) {
      const jobId = `checkin-${booking.id}`;
      
      // Schedule cron job
      const job = cron.schedule(this.dateToRateLimitString(reminderTime), async () => {
        await this.sendCheckInReminder(userId, booking);
        this.scheduledJobs.delete(jobId);
      }, { 
        scheduled: false,
        timezone: 'UTC'
      });

      job.start();
      this.scheduledJobs.set(jobId, job);
      
      logger.info(`Check-in reminder scheduled for booking ${booking.id} at ${reminderTime.toISOString()}`);
    }
  }

  /**
   * Send check-in reminder
   */
  async sendCheckInReminder(userId, booking) {
    const notification = {
      type: 'CHECK_IN_REMINDER',
      title: 'Check-in Available',
      message: `Check-in is now open for your flight ${booking.flightNumber}. Don't forget to check in!`,
      actionable: true,
      actions: [
        { label: 'Check In', action: 'check_in', data: { bookingId: booking.id } }
      ],
      metadata: {
        bookingId: booking.id,
        flightNumber: booking.flightNumber,
        category: 'reminder'
      }
    };

    return this.sendToUser(userId, notification);
  }

  /**
   * Set up scheduled tasks for periodic notifications
   */
  setupScheduledTasks() {
    // Daily task to check for upcoming flights and send reminders
    cron.schedule('0 9 * * *', async () => {
      logger.info('Running daily flight reminder check...');
      await this.checkUpcomingFlights();
    });

    // Hourly task to monitor price changes
    cron.schedule('0 * * * *', async () => {
      logger.info('Running hourly price check...');
      await this.checkPriceAlerts();
    });

    // Weekly promotional notifications
    cron.schedule('0 10 * * 1', async () => {
      logger.info('Running weekly promotional check...');
      await this.sendWeeklyPromotions();
    });

    logger.info('Scheduled tasks configured successfully');
  }

  /**
   * Initialize price monitoring system
   */
  initializePriceMonitoring() {
    // This would integrate with real flight APIs in production
    // For now, we'll set up mock price monitoring
    setInterval(async () => {
      await this.simulatePriceChanges();
    }, 5 * 60 * 1000); // Every 5 minutes

    logger.info('Price monitoring initialized');
  }

  /**
   * Check for upcoming flights and send appropriate notifications
   */
  async checkUpcomingFlights() {
    try {
      // This would query the database for upcoming flights
      // For demo purposes, we'll simulate this
      logger.info('Checking upcoming flights...');
      
      // Implementation would:
      // 1. Query database for flights in next 24-48 hours
      // 2. Send appropriate notifications (check-in reminders, departure alerts, etc.)
      // 3. Update notification tracking

    } catch (error) {
      logger.error('Error checking upcoming flights:', error);
    }
  }

  /**
   * Check for price alert conditions
   */
  async checkPriceAlerts() {
    try {
      // This would query saved searches with price alerts
      logger.info('Checking price alerts...');
      
      // Implementation would:
      // 1. Query database for active price alerts
      // 2. Check current prices via flight APIs
      // 3. Compare with target prices
      // 4. Send notifications for significant changes

    } catch (error) {
      logger.error('Error checking price alerts:', error);
    }
  }

  /**
   * Send weekly promotional notifications
   */
  async sendWeeklyPromotions() {
    try {
      // This would send promotional content to subscribed users
      logger.info('Sending weekly promotions...');
      
      const promotion = {
        type: 'PROMOTION',
        title: 'Weekend Flash Sale',
        message: '30% off all flights to Europe! Limited time offer expires in 2 days.',
        actionable: true,
        actions: [
          { label: 'Browse Deals', action: 'view_deals', data: { category: 'europe' } }
        ],
        metadata: {
          discount: 30,
          region: 'Europe',
          expiresIn: '2 days',
          category: 'promotion'
        }
      };

      // Send to all users who opted in for promotions
      // this.io.emit('promotion', promotion);

    } catch (error) {
      logger.error('Error sending weekly promotions:', error);
    }
  }

  /**
   * Simulate price changes for demonstration
   */
  async simulatePriceChanges() {
    // This would be replaced with real price API integration
    if (Math.random() < 0.1) { // 10% chance of price change simulation
      const mockAlert = {
        route: 'NYC → London',
        oldPrice: 650,
        newPrice: 580,
        priceChange: -70,
        searchParams: { origin: 'JFK', destination: 'LHR' }
      };

      // Send to demo user (in real implementation, this would be to users with matching alerts)
      // await this.sendPriceAlert('demo-user-id', mockAlert);
    }
  }

  /**
   * Store offline notification in Redis
   */
  async storeOfflineNotification(userId, notification) {
    if (!this.redis) return;

    try {
      const key = `offline_notifications:${userId}`;
      await this.redis.lpush(key, JSON.stringify(notification));
      await this.redis.ltrim(key, 0, 99); // Keep only last 100 notifications
      await this.redis.expire(key, 7 * 24 * 60 * 60); // Expire in 7 days
    } catch (error) {
      logger.error('Error storing offline notification:', error);
    }
  }

  /**
   * Get offline notifications for user
   */
  async getOfflineNotifications(userId) {
    if (!this.redis) return [];

    try {
      const key = `offline_notifications:${userId}`;
      const notifications = await this.redis.lrange(key, 0, -1);
      await this.redis.del(key); // Clear after retrieving
      
      return notifications.map(n => JSON.parse(n));
    } catch (error) {
      logger.error('Error retrieving offline notifications:', error);
      return [];
    }
  }

  /**
   * Cancel scheduled notifications for a booking
   */
  cancelScheduledNotifications(bookingId) {
    const jobId = `checkin-${bookingId}`;
    const job = this.scheduledJobs.get(jobId);
    
    if (job) {
      job.destroy();
      this.scheduledJobs.delete(jobId);
      logger.info(`Cancelled scheduled notifications for booking ${bookingId}`);
    }
  }

  /**
   * Generate unique notification ID
   */
  generateNotificationId() {
    return `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Convert Date to cron format
   */
  dateToRateLimitString(date) {
    return `${date.getUTCMinutes()} ${date.getUTCHours()} ${date.getUTCDate()} ${date.getUTCMonth() + 1} *`;
  }

  /**
   * Clean up resources
   */
  async cleanup() {
    logger.info('Cleaning up Notification Service...');
    
    // Cancel all scheduled jobs
    for (const [jobId, job] of this.scheduledJobs) {
      job.destroy();
      logger.info(`Cancelled scheduled job: ${jobId}`);
    }
    this.scheduledJobs.clear();

    // Clear price alert jobs
    for (const [alertId, job] of this.priceAlertJobs) {
      clearInterval(job);
      logger.info(`Cancelled price alert job: ${alertId}`);
    }
    this.priceAlertJobs.clear();

    logger.info('Notification Service cleanup completed');
  }
}

module.exports = NotificationService;