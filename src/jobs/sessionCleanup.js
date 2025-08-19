const cron = require('node-cron');
const BookingSession = require('../models/BookingSession');
const logger = require('../config/logger');

class SessionCleanupJob {
  constructor() {
    this.isRunning = false;
  }

  // Clean up expired booking sessions
  async cleanupExpiredSessions() {
    if (this.isRunning) {
      logger.info('Session cleanup already in progress, skipping...');
      return;
    }

    try {
      this.isRunning = true;
      logger.info('Starting session cleanup job...');

      // Mark expired sessions
      const expiredResult = await BookingSession.cleanupExpired();
      
      // Remove sessions that have been expired for more than 24 hours
      const deleteResult = await BookingSession.deleteMany({
        status: 'expired',
        expiresAt: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      });

      // Remove orphaned sessions (no activity for more than 7 days)
      const orphanedResult = await BookingSession.deleteMany({
        lastActivity: { $lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
      });

      logger.info('Session cleanup completed:', {
        expiredSessions: expiredResult.modifiedCount,
        deletedSessions: deleteResult.deletedCount,
        orphanedSessions: orphanedResult.deletedCount,
        timestamp: new Date().toISOString()
      });

      // Release expired seat reservations
      await this.releaseExpiredSeats();

    } catch (error) {
      logger.error('Session cleanup job failed:', error);
    } finally {
      this.isRunning = false;
    }
  }

  // Release expired seat reservations
  async releaseExpiredSeats() {
    try {
      const now = new Date();
      
      // Find sessions with expired seats
      const sessionsWithExpiredSeats = await BookingSession.find({
        'selectedSeats.expiresAt': { $lt: now },
        status: 'active'
      });

      let releasedSeatsCount = 0;

      for (const session of sessionsWithExpiredSeats) {
        const originalSeatCount = session.selectedSeats.length;
        session.removeExpiredSeats();
        
        if (session.selectedSeats.length !== originalSeatCount) {
          await session.save();
          releasedSeatsCount += (originalSeatCount - session.selectedSeats.length);
          
          logger.info(`Released ${originalSeatCount - session.selectedSeats.length} expired seats from session ${session.sessionId}`);
        }
      }

      if (releasedSeatsCount > 0) {
        logger.info(`Released ${releasedSeatsCount} expired seat reservations`);
      }

    } catch (error) {
      logger.error('Failed to release expired seats:', error);
    }
  }

  // Initialize cleanup schedules
  start() {
    logger.info('Starting session cleanup scheduler...');

    // Run every 15 minutes to release expired seats
    cron.schedule('*/15 * * * *', () => {
      this.releaseExpiredSeats();
    });

    // Run every hour to cleanup expired sessions
    cron.schedule('0 * * * *', () => {
      this.cleanupExpiredSessions();
    });

    // Run daily cleanup for old sessions
    cron.schedule('0 2 * * *', () => {
      this.cleanupExpiredSessions();
    });

    logger.info('Session cleanup scheduler started');
  }

  // Manual cleanup trigger (for testing)
  async runManualCleanup() {
    logger.info('Running manual session cleanup...');
    await this.cleanupExpiredSessions();
  }
}

module.exports = new SessionCleanupJob();