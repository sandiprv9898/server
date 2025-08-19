const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const userSchema = new mongoose.Schema({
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
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      'Please provide a valid email address'
    ]
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minLength: [8, 'Password must be at least 8 characters'],
    select: false // Don't include password in queries by default
  },
  phone: {
    type: String,
    trim: true,
    match: [/^\+?[\d\s\-\(\)]+$/, 'Please provide a valid phone number']
  },
  dateOfBirth: {
    type: Date
  },
  nationality: {
    type: String,
    trim: true,
    maxLength: [50, 'Nationality cannot exceed 50 characters']
  },
  passportNumber: {
    type: String,
    trim: true,
    maxLength: [20, 'Passport number cannot exceed 20 characters']
  },
  passportExpiry: {
    type: Date
  },
  role: {
    type: String,
    enum: ['user', 'admin', 'agent'],
    default: 'user'
  },
  isVerified: {
    type: Boolean,
    default: false
  },
  loyaltyProgram: {
    memberId: {
      type: String,
      unique: true,
      sparse: true
    },
    tier: {
      type: String,
      enum: ['silver', 'gold', 'platinum', 'diamond'],
      default: 'silver'
    },
    miles: {
      type: Number,
      default: 0,
      min: 0
    },
    upgradesAvailable: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  preferences: {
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
    notifications: {
      email: {
        type: Boolean,
        default: true
      },
      sms: {
        type: Boolean,
        default: false
      },
      push: {
        type: Boolean,
        default: true
      }
    }
  },
  workspaces: [{
    name: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: ['personal', 'business', 'family'],
      default: 'personal'
    },
    isDefault: {
      type: Boolean,
      default: false
    }
  }],
  resetPasswordToken: String,
  resetPasswordExpire: Date,
  emailVerificationToken: String,
  emailVerificationExpire: Date,
  lastLogin: Date,
  loginAttempts: {
    type: Number,
    default: 0
  },
  lockUntil: Date
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for full name
userSchema.virtual('fullName').get(function() {
  return `${this.firstName} ${this.lastName}`;
});

// Virtual for account locked
userSchema.virtual('isLocked').get(function() {
  return !!(this.lockUntil && this.lockUntil > Date.now());
});

// Indexes
userSchema.index({ email: 1 });
userSchema.index({ 'loyaltyProgram.memberId': 1 });
userSchema.index({ role: 1 });
userSchema.index({ createdAt: -1 });

// Pre-save middleware to hash password
userSchema.pre('save', async function(next) {
  // Only run if password is modified
  if (!this.isModified('password')) return next();

  // Hash password with cost of 12
  const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS) || 12;
  this.password = await bcrypt.hash(this.password, saltRounds);
  next();
});

// Pre-save middleware to generate loyalty member ID
userSchema.pre('save', function(next) {
  if (!this.loyaltyProgram.memberId && this.isNew) {
    // Generate unique member ID: FB + timestamp + random
    const timestamp = Date.now().toString().slice(-6);
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    this.loyaltyProgram.memberId = `FB${timestamp}${random}`;
  }
  next();
});

// Pre-save middleware to set default workspace
userSchema.pre('save', function(next) {
  if (this.isNew && this.workspaces.length === 0) {
    this.workspaces.push({
      name: 'Personal Travel',
      type: 'personal',
      isDefault: true
    });
  }
  next();
});

// Method to compare password
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Method to generate JWT token
userSchema.methods.generateAuthToken = function() {
  return jwt.sign(
    { 
      id: this._id,
      email: this.email,
      role: this.role
    },
    process.env.JWT_SECRET || 'fallback-secret-key',
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// Method to generate refresh token
userSchema.methods.generateRefreshToken = function() {
  return jwt.sign(
    { id: this._id },
    process.env.JWT_REFRESH_SECRET || 'fallback-refresh-secret',
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
};

// Method to handle failed login attempts
userSchema.methods.incLoginAttempts = function() {
  const maxAttempts = 5;
  const lockTime = 2 * 60 * 60 * 1000; // 2 hours

  // If we have a previous lock that has expired, restart at 1
  if (this.lockUntil && this.lockUntil < Date.now()) {
    return this.updateOne({
      $unset: {
        loginAttempts: 1,
        lockUntil: 1
      }
    });
  }

  const updates = { $inc: { loginAttempts: 1 } };

  // If we've reached max attempts and it's not locked, lock account
  if (this.loginAttempts + 1 >= maxAttempts && !this.isLocked) {
    updates.$set = { lockUntil: Date.now() + lockTime };
  }

  return this.updateOne(updates);
};

// Method to reset login attempts
userSchema.methods.resetLoginAttempts = function() {
  return this.updateOne({
    $unset: {
      loginAttempts: 1,
      lockUntil: 1
    }
  });
};

// Method to add miles to loyalty program
userSchema.methods.addMiles = function(miles, description) {
  this.loyaltyProgram.miles += miles;
  
  // Update tier based on miles
  if (this.loyaltyProgram.miles >= 100000) {
    this.loyaltyProgram.tier = 'diamond';
  } else if (this.loyaltyProgram.miles >= 50000) {
    this.loyaltyProgram.tier = 'platinum';
  } else if (this.loyaltyProgram.miles >= 25000) {
    this.loyaltyProgram.tier = 'gold';
  } else {
    this.loyaltyProgram.tier = 'silver';
  }
  
  return this.save();
};

module.exports = mongoose.model('User', userSchema);