const mongoose = require('mongoose');

const printSchema = new mongoose.Schema(
  {
    contractorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    contractorActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    title: {
      type: String,
      trim: true,
      required: [true, 'Title is required'],
    },
    description: {
      type: String,
      trim: true,
    },
    price: {
      type: Number,
      min: [500, 'Minimum price is 500 minor units (Rs 5)'],
    },
    currency: {
      type: String,
      default: 'PKR',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    image: {
      type: String, // Cloudinary original public_id (authenticated)
    },
    previewImage: {
      type: String, // Cloudinary preview public_id (public)
    },
    priceHistory: [
      {
        price: Number,
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    priceVersion: {
      type: Number,
      default: 0,
    },
    tags: [
      {
        type: String,
        trim: true,
        enum: {
          values: ['landscape', 'portrait', 'nature', 'urban', 'abstract'],
          message: '{VALUE} is not a valid tag',
        },
      },
    ],
    rightsConfirmedAt: {
      type: Date,
    },
    deletedAt: {
      type: Date,
      default: null,
      index: true,
    },
    reviewFlag: {
      type: Boolean,
      default: false,
    },
    perceptualHash: {
      type: String,
      select: false, // Default to hide
    },
  },
  { 
    timestamps: true,
    optimisticConcurrency: true, 
  }
);

// Strip whitespace to check for purely empty strings
printSchema.pre('validate', function(next) {
  if (this.title && this.title.trim().length === 0) {
    this.title = undefined; // trigger validation error
  }
  if (this.description && this.description.trim().length === 0) {
    this.description = undefined;
  }
  next();
});

// Text index for search
printSchema.index({ title: 'text', description: 'text', tags: 'text' });
// Compound index for price sorting
printSchema.index({ status: 1, contractorActive: 1, price: 1, _id: 1 });

// Transform to expose version and remove internal fields
printSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.version = ret.__v;
    delete ret.__v;
    delete ret.deletedAt;
    return ret;
  },
});

module.exports = mongoose.model('Print', printSchema);
