const mongoose = require('mongoose');

/**
 * Notification Model
 * Stores notifications for users with full metadata and tracking
 */
const notificationSchema = new mongoose.Schema({
  // Basic notification info
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  type: {
    type: String,
    required: true,
    enum: [
      'PRICE_DROP',
      'PRICE_INCREASE', 
      'BOOKING_CONFIRMED',
      'BOOKING_CANCELLED',
      'CHECK_IN_REMINDER',
      'FLIGHT_DELAYED',
      'GATE_CHANGE',
      'PROMOTION',
      'SYSTEM_UPDATE',
      'LOYALTY_POINTS'
    ]
  },
  title: {
    type: String,
    required: true,
    maxLength: 200
  },
  message: {
    type: String,
    required: true,
    maxLength: 1000
  },
  
  // Status and priority
  read: {
    type: Boolean,
    default: false,
    index: true
  },
  readAt: {
    type: Date,
    default: null
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'medium'
  },
  
  // Actions and interactivity
  actionable: {
    type: Boolean,
    default: false
  },
  actions: [{
    label: {
      type: String,
      required: true,
      maxLength: 50
    },
    action: {
      type: String,
      required: true,
      enum: [
        'view_flights',
        'book_now',
        'view_booking',
        'check_in',
        'add_calendar',
        'view_loyalty',
        'view_deals',
        'view_flight_status'
      ]
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  }],
  
  // Metadata for context
  metadata: {
    // Generic metadata
    category: {
      type: String,
      enum: ['price_alert', 'booking', 'flight_status', 'loyalty', 'promotion', 'system', 'reminder'],
      required: true
    },
    
    // Price alert specific
    searchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SavedSearch',
      sparse: true
    },
    oldPrice: Number,
    newPrice: Number,
    priceChange: Number,
    route: String,
    
    // Booking specific
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      sparse: true
    },
    bookingReference: String,
    flightNumber: String,
    destination: String,
    
    // Flight specific
    flightId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Flight',
      sparse: true
    },
    delayMinutes: Number,
    newDepartureTime: Date,
    oldGate: String,
    newGate: String,
    
    // Loyalty specific
    pointsEarned: Number,
    totalPoints: Number,
    tier: String,
    
    // Promotion specific
    discount: Number,
    region: String,
    expiresAt: Date,
    
    // Additional context
    relatedEntities: [{
      type: {
        type: String,
        enum: ['booking', 'flight', 'search', 'user']
      },
      id: mongoose.Schema.Types.ObjectId,
      reference: String
    }]
  },
  
  // Delivery tracking
  deliveryStatus: {
    realtime: {
      type: Boolean,
      default: false
    },
    email: {
      sent: {
        type: Boolean,
        default: false
      },
      sentAt: Date,
      messageId: String
    },
    push: {
      sent: {
        type: Boolean,
        default: false
      },
      sentAt: Date,
      platform: {
        type: String,
        enum: ['web', 'ios', 'android']
      }
    }
  },
  
  // Expiry and cleanup
  expiresAt: {
    type: Date,
    default: null,
    index: { expireAfterSeconds: 0 } // TTL index
  },
  persistent: {
    type: Boolean,
    default: true
  },
  
  // Tracking
  clickedAt: Date,
  dismissedAt: Date,
  interactionCount: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true, // adds createdAt and updatedAt
  toJSON: { 
    virtuals: true,
    transform: function(doc, ret) {
      // Remove sensitive data from JSON output
      delete ret.__v;
      return ret;
    }
  },
  toObject: { virtuals: true }
});

// Indexes for performance
notificationSchema.index({ userId: 1, createdAt: -1 }); // Main query index
notificationSchema.index({ userId: 1, read: 1, priority: 1 }); // Filtering index
notificationSchema.index({ type: 1, createdAt: -1 }); // Type-based queries
notificationSchema.index({ 'metadata.category': 1, createdAt: -1 }); // Category queries
notificationSchema.index({ 'metadata.bookingId': 1 }, { sparse: true }); // Booking notifications
notificationSchema.index({ 'metadata.searchId': 1 }, { sparse: true }); // Search notifications
notificationSchema.index({ expiresAt: 1 }, { sparse: true }); // TTL cleanup

// Virtual for relative time
notificationSchema.virtual('timeAgo').get(function() {
  const now = new Date();
  const diff = now - this.createdAt;
  const minutes = Math.floor(diff / 60000);
  
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  
  return this.createdAt.toLocaleDateString();
});

// Virtual for computed priority score
notificationSchema.virtual('priorityScore').get(function() {
  const priorityScores = { low: 1, medium: 2, high: 3 };
  let score = priorityScores[this.priority] || 2;
  
  // Increase score for unread notifications
  if (!this.read) score += 1;
  
  // Increase score for actionable notifications
  if (this.actionable) score += 0.5;
  
  // Decrease score for older notifications
  const ageHours = (new Date() - this.createdAt) / (1000 * 60 * 60);
  if (ageHours > 24) score -= 0.5;
  if (ageHours > 168) score -= 1; // 1 week
  
  return Math.max(0, score);
});

// Static methods for common queries
notificationSchema.statics.findForUser = function(userId, options = {}) {
  const {
    page = 1,
    limit = 20,
    type,
    read,
    priority,
    category,
    sortBy = 'createdAt',
    sortOrder = -1
  } = options;
  
  const query = { userId };
  
  // Apply filters
  if (type) query.type = type;
  if (read !== undefined) query.read = read;
  if (priority) query.priority = priority;
  if (category) query['metadata.category'] = category;
  
  const skip = (page - 1) * limit;
  const sort = { [sortBy]: sortOrder };
  
  return this.find(query)
    .sort(sort)
    .limit(limit)
    .skip(skip)
    .lean();
};

notificationSchema.statics.getUnreadCount = function(userId) {
  return this.countDocuments({ userId, read: false });
};

notificationSchema.statics.getPriorityCount = function(userId) {
  return this.countDocuments({ 
    userId, 
    read: false, 
    priority: 'high' 
  });
};

notificationSchema.statics.getActionableCount = function(userId) {
  return this.countDocuments({ 
    userId, 
    read: false, 
    actionable: true 
  });
};

notificationSchema.statics.markAllRead = function(userId) {
  return this.updateMany(
    { userId, read: false },
    { 
      read: true, 
      readAt: new Date() 
    }
  );
};

notificationSchema.statics.deleteOldNotifications = function(daysOld = 30) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);
  
  return this.deleteMany({
    createdAt: { $lt: cutoffDate },
    persistent: false,
    read: true
  });
};

// Instance methods
notificationSchema.methods.markAsRead = function() {
  this.read = true;
  this.readAt = new Date();
  return this.save();
};

notificationSchema.methods.recordClick = function() {
  this.clickedAt = new Date();
  this.interactionCount += 1;
  return this.save();
};

notificationSchema.methods.dismiss = function() {
  this.dismissedAt = new Date();
  return this.save();
};

notificationSchema.methods.isExpired = function() {
  return this.expiresAt && new Date() > this.expiresAt;
};

// Pre-save middleware
notificationSchema.pre('save', function(next) {
  // Set default priority based on type
  if (this.isNew && !this.priority) {
    const highPriorityTypes = [
      'BOOKING_CONFIRMED', 
      'BOOKING_CANCELLED', 
      'FLIGHT_DELAYED', 
      'GATE_CHANGE',
      'PRICE_DROP'
    ];
    
    this.priority = highPriorityTypes.includes(this.type) ? 'high' : 'medium';
  }
  
  // Set expiry for non-persistent notifications
  if (this.isNew && !this.persistent && !this.expiresAt) {
    const expiryHours = this.priority === 'high' ? 168 : 72; // 7 days for high, 3 days for others
    this.expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);
  }
  
  next();
});

// Post-save middleware for analytics
notificationSchema.post('save', function(doc, next) {
  // Could trigger analytics events here
  // e.g., track notification creation, delivery status changes, etc.
  next();
});

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;