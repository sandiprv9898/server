const mongoose = require('mongoose');
const logger = require('./logger');

class Database {
  constructor() {
    this.connect();
  }

  connect() {
    const mongoUri = process.env.NODE_ENV === 'test' 
      ? process.env.MONGODB_TEST_URI 
      : process.env.MONGODB_URI;

    mongoose
      .connect(mongoUri, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
      })
      .then(() => {
        logger.info(`MongoDB connected successfully to ${process.env.NODE_ENV} database`);
      })
      .catch((error) => {
        logger.error('MongoDB connection failed:', error);
        process.exit(1);
      });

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