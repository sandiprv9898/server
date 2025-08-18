const mongoose = require('mongoose');

const passengerSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['adult', 'child', 'infant'],
    default: 'adult'
  },
  title: {
    type: String,
    enum: ['Mr', 'Mrs', 'Ms', 'Dr', 'Prof'],
    required: [true, 'Passenger title is required']
  },
  firstName: {
    type: String,
    required: [true, 'First name is required'],
    trim: true,
    maxLength: [50, 'First name cannot exceed 50 characters']
  },
  lastName: {
    type: String,
    required: [true, 'Last name is required'],
    trim: true,
    maxLength: [50, 'Last name cannot exceed 50 characters']
  },
  dateOfBirth: {
    type: Date,
    required: [true, 'Date of birth is required']
  },
  gender: {
    type: String,
    enum: ['male', 'female', 'other'],
    required: [true, 'Gender is required']
  },
  nationality: {
    type: String,
    required: [true, 'Nationality is required'],
    trim: true
  },
  passportNumber: {
    type: String,
    required: [true, 'Passport number is required'],
    trim: true,
    uppercase: true
  },
  passportExpiry: {
    type: Date,
    required: [true, 'Passport expiry is required']
  },
  seatPreference: {
    type: String,
    enum: ['window', 'aisle', 'middle', 'any'],
    default: 'any'
  },
  mealPreference: {
    type: String,
    enum: ['regular', 'vegetarian', 'vegan', 'kosher', 'halal', 'diabetic', 'child'],
    default: 'regular'
  },
  specialRequests: [String],
  frequentFlyer: {
    program: String,
    number: String
  }
}, { _id: true });

const seatSchema = new mongoose.Schema({
  seatNumber: {
    type: String,
    required: [true, 'Seat number is required'],
    trim: true,
    uppercase: true
  },
  cabinClass: {
    type: String,
    enum: ['business', 'premium', 'economy'],
    required: [true, 'Cabin class is required']
  },
  seatType: {
    type: String,
    enum: ['window', 'middle', 'aisle'],
    required: [true, 'Seat type is required']
  },
  price: {
    type: Number,
    required: [true, 'Seat price is required'],
    min: [0, 'Seat price cannot be negative']
  },
  passengerRef: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'Passenger reference is required']
  }
}, { _id: true });

const extraSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['baggage', 'meal', 'insurance', 'lounge', 'wifi', 'priority-boarding'],
    required: [true, 'Extra type is required']
  },
  name: {
    type: String,
    required: [true, 'Extra name is required'],
    trim: true
  },
  description: String,
  price: {
    type: Number,
    required: [true, 'Extra price is required'],
    min: [0, 'Extra price cannot be negative']
  },
  quantity: {
    type: Number,
    default: 1,
    min: [1, 'Quantity must be at least 1']
  },
  passengerRef: mongoose.Schema.Types.ObjectId // Optional, some extras apply to all passengers
}, { _id: true });

const paymentSchema = new mongoose.Schema({
  method: {
    type: String,
    enum: ['credit-card', 'debit-card', 'paypal', 'bank-transfer', 'miles'],
    required: [true, 'Payment method is required']
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'refunded', 'partially-refunded'],
    default: 'pending'
  },
  amount: {
    type: Number,
    required: [true, 'Payment amount is required'],
    min: [0, 'Payment amount cannot be negative']
  },
  currency: {
    type: String,
    default: 'USD',
    uppercase: true,
    length: [3, 'Currency code must be 3 characters']
  },
  transactionId: String,
  stripePaymentIntentId: String,
  paymentDate: Date,
  refunds: [{
    amount: {
      type: Number,
      required: true,
      min: [0, 'Refund amount cannot be negative']
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    processedDate: {
      type: Date,
      default: Date.now
    },
    transactionId: String
  }]
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  bookingReference: {
    type: String,
    required: [true, 'Booking reference is required'],
    unique: true,
    trim: true,
    uppercase: true,
    match: [/^FB[A-Z0-9]{6}$/, 'Invalid booking reference format']
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User is required']
  },
  flights: {
    outbound: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Flight',
      required: [true, 'Outbound flight is required']
    },
    return: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Flight'
    }
  },
  tripType: {
    type: String,
    enum: ['one-way', 'round-trip'],
    required: [true, 'Trip type is required']
  },
  passengers: {
    type: [passengerSchema],
    required: [true, 'At least one passenger is required'],
    validate: {
      validator: function(passengers) {
        return passengers && passengers.length > 0 && passengers.length <= 9;
      },
      message: 'Must have between 1 and 9 passengers'
    }
  },
  seats: {
    outbound: [seatSchema],
    return: [seatSchema]
  },
  extras: [extraSchema],
  contactInfo: {
    email: {
      type: String,
      required: [true, 'Contact email is required'],
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email format']
    },
    phone: {
      type: String,
      required: [true, 'Contact phone is required'],
      trim: true
    },
    emergencyContact: {
      name: String,
      phone: String,
      relationship: String
    }
  },
  pricing: {
    baseFare: {
      type: Number,
      required: [true, 'Base fare is required'],
      min: [0, 'Base fare cannot be negative']
    },
    taxes: {
      type: Number,
      default: 0,
      min: [0, 'Taxes cannot be negative']
    },
    fees: {
      type: Number,
      default: 0,
      min: [0, 'Fees cannot be negative']
    },
    seatFees: {
      type: Number,
      default: 0,
      min: [0, 'Seat fees cannot be negative']
    },
    extrasFees: {
      type: Number,
      default: 0,
      min: [0, 'Extras fees cannot be negative']
    },
    discounts: {
      type: Number,
      default: 0,
      min: [0, 'Discounts cannot be negative']
    },
    total: {
      type: Number,
      required: [true, 'Total price is required'],
      min: [0, 'Total price cannot be negative']
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true
    }
  },
  payment: paymentSchema,
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'checked-in', 'completed', 'cancelled', 'refunded'],
    default: 'pending'
  },
  checkIn: {
    outbound: {
      isCheckedIn: { type: Boolean, default: false },
      checkInDate: Date,
      boardingPasses: [{
        passengerRef: mongoose.Schema.Types.ObjectId,
        barcodeData: String,
        qrCodeData: String,
        gate: String,
        boardingTime: String,
        seat: String
      }]
    },
    return: {
      isCheckedIn: { type: Boolean, default: false },
      checkInDate: Date,
      boardingPasses: [{
        passengerRef: mongoose.Schema.Types.ObjectId,
        barcodeData: String,
        qrCodeData: String,
        gate: String,
        boardingTime: String,
        seat: String
      }]
    }
  },
  promoCode: {
    code: String,
    discountAmount: {
      type: Number,
      default: 0,
      min: [0, 'Discount amount cannot be negative']
    },
    discountType: {
      type: String,
      enum: ['fixed', 'percentage'],
      default: 'fixed'
    }
  },
  loyaltyPoints: {
    earned: {
      type: Number,
      default: 0,
      min: [0, 'Loyalty points earned cannot be negative']
    },
    used: {
      type: Number,
      default: 0,
      min: [0, 'Loyalty points used cannot be negative']
    }
  },
  changes: [{
    type: {
      type: String,
      enum: ['flight-change', 'seat-change', 'passenger-update', 'cancellation'],
      required: true
    },
    description: {
      type: String,
      required: true
    },
    fee: {
      type: Number,
      default: 0,
      min: [0, 'Change fee cannot be negative']
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    processedDate: {
      type: Date,
      default: Date.now
    },
    oldValue: mongoose.Schema.Types.Mixed,
    newValue: mongoose.Schema.Types.Mixed
  }],
  notifications: [{
    type: {
      type: String,
      enum: ['booking-confirmation', 'check-in-reminder', 'flight-delay', 'gate-change', 'cancellation'],
      required: true
    },
    channel: {
      type: String,
      enum: ['email', 'sms', 'push'],
      required: true
    },
    sentDate: {
      type: Date,
      default: Date.now
    },
    delivered: {
      type: Boolean,
      default: false
    },
    content: String
  }],
  workspace: {
    type: String,
    default: 'personal'
  },
  isGroupBooking: {
    type: Boolean,
    default: false
  },
  groupBookingDetails: {
    groupName: String,
    contactPerson: String,
    corporateAccount: String,
    specialRequests: String
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for total passengers
bookingSchema.virtual('totalPassengers').get(function() {
  return this.passengers ? this.passengers.length : 0;
});

// Virtual for booking age in days
bookingSchema.virtual('bookingAge').get(function() {
  const now = new Date();
  const created = new Date(this.createdAt);
  const diffTime = Math.abs(now - created);
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
});

// Virtual for check-in eligibility
bookingSchema.virtual('canCheckIn').get(function() {
  if (this.status !== 'confirmed') return false;
  
  // Can check in 24 hours before departure
  const now = new Date();
  const departure = new Date(this.flights.outbound.schedule?.departure?.date);
  const checkInTime = new Date(departure.getTime() - 24 * 60 * 60 * 1000);
  
  return now >= checkInTime && !this.checkIn.outbound.isCheckedIn;
});

// Indexes
bookingSchema.index({ bookingReference: 1 });
bookingSchema.index({ user: 1, createdAt: -1 });
bookingSchema.index({ 'flights.outbound': 1 });
bookingSchema.index({ 'flights.return': 1 });
bookingSchema.index({ status: 1 });
bookingSchema.index({ 'contactInfo.email': 1 });
bookingSchema.index({ 'payment.status': 1 });
bookingSchema.index({ createdAt: -1 });

// Pre-save middleware to generate booking reference
bookingSchema.pre('save', function(next) {
  if (!this.bookingReference && this.isNew) {
    // Generate unique booking reference: FB + 6 random alphanumeric chars
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let reference = 'FB';
    for (let i = 0; i < 6; i++) {
      reference += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    this.bookingReference = reference;
  }
  next();
});

// Pre-save middleware to calculate pricing
bookingSchema.pre('save', function(next) {
  if (this.isModified('pricing') || this.isNew) {
    const subtotal = this.pricing.baseFare + this.pricing.taxes + this.pricing.fees + 
                    this.pricing.seatFees + this.pricing.extrasFees;
    this.pricing.total = Math.max(0, subtotal - this.pricing.discounts);
  }
  next();
});

// Method to calculate total refund amount
bookingSchema.methods.calculateRefund = function() {
  const now = new Date();
  const departure = new Date(this.flights.outbound.schedule?.departure?.date);
  const hoursUntilDeparture = (departure - now) / (1000 * 60 * 60);
  
  let cancellationFee = 0;
  
  if (hoursUntilDeparture > 168) { // More than 7 days
    cancellationFee = this.pricing.total * 0.1; // 10% fee
  } else if (hoursUntilDeparture > 24) { // More than 1 day
    cancellationFee = this.pricing.total * 0.25; // 25% fee
  } else if (hoursUntilDeparture > 0) { // Same day
    cancellationFee = this.pricing.total * 0.5; // 50% fee
  } else {
    return 0; // No refund after departure
  }
  
  return Math.max(0, this.pricing.total - cancellationFee);
};

// Method to check if booking can be modified
bookingSchema.methods.canModify = function() {
  if (!['confirmed', 'pending'].includes(this.status)) return false;
  
  const now = new Date();
  const departure = new Date(this.flights.outbound.schedule?.departure?.date);
  const hoursUntilDeparture = (departure - now) / (1000 * 60 * 60);
  
  return hoursUntilDeparture > 2; // Can modify up to 2 hours before departure
};

// Method to generate boarding pass data
bookingSchema.methods.generateBoardingPassData = function(passengerIndex, flightType = 'outbound') {
  const passenger = this.passengers[passengerIndex];
  const seat = this.seats[flightType][passengerIndex];
  
  if (!passenger || !seat) return null;
  
  const barcodeData = `${this.bookingReference}-${passenger._id}-${seat.seatNumber}`;
  const qrCodeData = JSON.stringify({
    bookingRef: this.bookingReference,
    passenger: `${passenger.firstName} ${passenger.lastName}`,
    seat: seat.seatNumber,
    gate: 'A12', // This would come from flight data
    flight: this.flights[flightType].flightNumber,
    departure: this.flights[flightType].schedule?.departure?.time
  });
  
  return { barcodeData, qrCodeData };
};

// Method to add notification
bookingSchema.methods.addNotification = function(type, channel, content) {
  this.notifications.push({
    type,
    channel,
    content,
    delivered: false
  });
  return this.save();
};

// Static method to find bookings by user
bookingSchema.statics.findByUser = function(userId, options = {}) {
  const query = { user: userId };
  
  if (options.status) {
    query.status = options.status;
  }
  
  if (options.workspace) {
    query.workspace = options.workspace;
  }
  
  return this.find(query)
    .populate('flights.outbound flights.return', 'flightNumber airline route schedule status')
    .populate('user', 'firstName lastName email loyaltyProgram')
    .sort({ createdAt: -1 })
    .limit(options.limit || 50);
};

module.exports = mongoose.model('Booking', bookingSchema);