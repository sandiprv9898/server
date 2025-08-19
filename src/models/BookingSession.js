const mongoose = require('mongoose');

const bookingSessionSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null // Allow anonymous sessions
  },
  currentStep: {
    type: Number,
    required: true,
    min: 1,
    max: 6,
    default: 1
  },
  selectedFlight: {
    flightId: String,
    airline: String,
    flightNumber: String,
    origin: {
      code: String,
      city: String
    },
    destination: {
      code: String,
      city: String
    },
    departure: {
      time: String,
      date: String
    },
    arrival: {
      time: String,
      date: String
    },
    duration: String,
    price: Number,
    searchCriteria: {
      passengers: Number,
      class: String
    }
  },
  selectedSeats: [{
    seatId: String,
    seatNumber: String,
    section: String,
    price: Number,
    isWindow: Boolean,
    isAisle: Boolean,
    reservedAt: {
      type: Date,
      default: Date.now
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 15 * 60 * 1000) // 15 minutes
    }
  }],
  passengers: [{
    id: Number,
    type: String,
    title: String,
    firstName: String,
    lastName: String,
    dateOfBirth: String,
    gender: String,
    nationality: String,
    passportNumber: String,
    passportExpiry: String,
    specialRequests: [String],
    frequentFlyer: {
      program: String,
      number: String
    }
  }],
  contactInfo: {
    email: String,
    phone: String,
    emergencyContact: {
      name: String,
      phone: String,
      relationship: String
    }
  },
  paymentInfo: {
    method: {
      type: String,
      default: 'credit_card'
    },
    // Note: Never store actual payment details
    cardLast4: String,
    cardBrand: String,
    billingAddress: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: String
    }
  },
  bookingExtras: {
    meals: [{
      name: String,
      price: Number,
      description: String
    }],
    baggage: [{
      type: String,
      weight: String,
      price: Number
    }],
    insurance: {
      type: Boolean,
      default: false
    },
    lounge: {
      type: Boolean,
      default: false
    },
    fastTrack: {
      type: Boolean,
      default: false
    },
    wifi: {
      type: Boolean,
      default: false
    }
  },
  pricing: {
    baseFare: Number,
    seats: Number,
    extras: Number,
    taxes: Number,
    discount: Number,
    total: Number,
    currency: {
      type: String,
      default: 'USD'
    },
    lastUpdated: {
      type: Date,
      default: Date.now
    }
  },
  promoCode: String,
  appliedDiscount: {
    type: Number,
    default: 0
  },
  status: {
    type: String,
    enum: ['active', 'expired', 'completed', 'cancelled'],
    default: 'active'
  },
  expiresAt: {
    type: Date,
    default: () => new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours
    index: { expireAfterSeconds: 0 }
  },
  lastActivity: {
    type: Date,
    default: Date.now
  },
  metadata: {
    userAgent: String,
    ipAddress: String,
    referrer: String,
    language: String
  }
}, {
  timestamps: true
});

// Index for efficient queries
bookingSessionSchema.index({ sessionId: 1, userId: 1 });
bookingSessionSchema.index({ expiresAt: 1 });
bookingSessionSchema.index({ 'selectedSeats.expiresAt': 1 });

// Methods
bookingSessionSchema.methods.isExpired = function() {
  return this.expiresAt < new Date();
};

bookingSessionSchema.methods.hasExpiredSeats = function() {
  const now = new Date();
  return this.selectedSeats.some(seat => seat.expiresAt < now);
};

bookingSessionSchema.methods.removeExpiredSeats = function() {
  const now = new Date();
  this.selectedSeats = this.selectedSeats.filter(seat => seat.expiresAt >= now);
  return this;
};

bookingSessionSchema.methods.extendSession = function(hours = 2) {
  this.expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  this.lastActivity = new Date();
  return this;
};

bookingSessionSchema.methods.extendSeatReservation = function(minutes = 15) {
  const newExpiry = new Date(Date.now() + minutes * 60 * 1000);
  this.selectedSeats.forEach(seat => {
    seat.expiresAt = newExpiry;
  });
  return this;
};

// Statics
bookingSessionSchema.statics.findActiveSession = function(sessionId, userId = null) {
  const query = { 
    sessionId, 
    status: 'active',
    expiresAt: { $gt: new Date() }
  };
  
  if (userId) {
    query.userId = userId;
  }
  
  return this.findOne(query);
};

bookingSessionSchema.statics.cleanupExpired = function() {
  return this.updateMany(
    { 
      $or: [
        { expiresAt: { $lt: new Date() } },
        { 'selectedSeats.expiresAt': { $lt: new Date() } }
      ]
    },
    { 
      status: 'expired',
      selectedSeats: []
    }
  );
};

module.exports = mongoose.model('BookingSession', bookingSessionSchema);