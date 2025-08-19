const mongoose = require('mongoose');
const logger = require('./logger');

class Database {
  constructor() {
    this.connect();
  }

  async connect() {
    const mongoUri = process.env.NODE_ENV === 'test' 
      ? process.env.MONGODB_TEST_URI 
      : process.env.MONGODB_URI;

    if (!mongoUri) {
      logger.error('MongoDB URI is not defined in environment variables');
      process.exit(1);
    }

    const maxRetries = 5;
    let retries = 0;

    while (retries < maxRetries) {
      try {
        await mongoose.connect(mongoUri, {
          useNewUrlParser: true,
          useUnifiedTopology: true,
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
        });
        logger.info(`MongoDB connected successfully to ${process.env.NODE_ENV} database`);
        break;
      } catch (error) {
        retries++;
        logger.error(`MongoDB connection attempt ${retries} failed:`, error.message);
        
        if (retries >= maxRetries) {
          logger.error('Max retries reached. MongoDB connection failed');
          process.exit(1);
        }
        
        logger.info(`Retrying in 5 seconds... (${retries}/${maxRetries})`);
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }

    // MongoDB connection events
    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
    });

    mongoose.connection.on('error', (error) => {
      logger.error('MongoDB connection error:', error);
    });

    // Graceful shutdown
    process.on('SIGINT', async () => {
      await mongoose.connection.close();
      logger.info('MongoDB connection closed through app termination');
      process.exit(0);
    });
  }

  async disconnect() {
    await mongoose.connection.close();
    logger.info('MongoDB connection closed');
  }
}

module.exports = new Database();