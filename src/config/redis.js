const redis = require('redis');
const logger = require('./logger');

class Redis {
  constructor() {
    this.client = null;
    this.connect();
  }

  async connect() {
    try {
      this.client = redis.createClient({
        url: process.env.REDIS_URL || 'redis://localhost:6379',
        password: process.env.REDIS_PASSWORD || undefined,
      });

      this.client.on('error', (error) => {
        logger.error('Redis connection error:', error);
      });

      this.client.on('connect', () => {
        logger.info('Redis connected successfully');
      });

      this.client.on('disconnect', () => {
        logger.warn('Redis disconnected');
      });

      await this.client.connect();
    } catch (error) {
      logger.error('Failed to connect to Redis:', error);
      // Continue without Redis if connection fails
    }
  }

  async get(key) {
    try {
      if (!this.client || !this.client.isReady) return null;
      return await this.client.get(key);
    } catch (error) {
      logger.error(`Redis GET error for key ${key}:`, error);
      return null;
    }
  }

  async set(key, value, expireInSeconds = 3600) {
    try {
      if (!this.client || !this.client.isReady) return false;
      await this.client.setEx(key, expireInSeconds, value);
      return true;
    } catch (error) {
      logger.error(`Redis SET error for key ${key}:`, error);
      return false;
    }
  }

  async del(key) {
    try {
      if (!this.client || !this.client.isReady) return false;
      await this.client.del(key);
      return true;
    } catch (error) {
      logger.error(`Redis DEL error for key ${key}:`, error);
      return false;
    }
  }

  async exists(key) {
    try {
      if (!this.client || !this.client.isReady) return false;
      const result = await this.client.exists(key);
      return result === 1;
    } catch (error) {
      logger.error(`Redis EXISTS error for key ${key}:`, error);
      return false;
    }
  }

  async flushAll() {
    try {
      if (!this.client || !this.client.isReady) return false;
      await this.client.flushAll();
      return true;
    } catch (error) {
      logger.error('Redis FLUSHALL error:', error);
      return false;
    }
  }

  async disconnect() {
    try {
      if (this.client && this.client.isReady) {
        await this.client.quit();
        logger.info('Redis connection closed');
      }
    } catch (error) {
      logger.error('Error closing Redis connection:', error);
    }
  }

  isConnected() {
    return this.client && this.client.isReady;
  }
}

module.exports = new Redis();